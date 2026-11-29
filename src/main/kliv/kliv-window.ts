// The see-through layer "Shake to ask" draws on: one display at a time, above every app, made on the first shake and
// let go again when it was not used for a while. It is a panel, so it takes the mouse and the keys without bringing
// Kliv forward; the app they were in stays the app he is in.
import { app, BrowserWindow, screen, type Display } from 'electron'
import { join } from 'node:path'

const UNUSED_MS = 10 * 60_000
/** A page that does not answer never gets to cover the screen. */
const ANSWER_MS = 4000
const GONE_MS = 1500
/** A moment without the keys is nothing. */
const BLUR_MS = 140
/** The card's page is moved before its window is shown. */
const CARD_MS = 70
/** The Mac needs a moment to see the layer let the mouse through. */
const THROUGH_MS = 40
/** Room for the card's shadow. */
const CARD_EDGE = 44

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

let layer: BrowserWindow | null = null
let shownOn: Display | null = null
/** The whole layer takes the mouse, not only a kept card. */
let hasMouse = false
let unusedTimer: NodeJS.Timeout | null = null
let whenReady: (() => void) | null = null
let goneTimer: NodeJS.Timeout | null = null
/** The popup or card he can click while everything else is his, in the layer's own points. */
let hot: { x: number; y: number; width: number; height: number } | null = null
let isHeld = false
let backTimer: NodeJS.Timeout | null = null
/** Only the kept card is left, in a window of its size. */
let isCardOnly = false

/** Not __dirname: this module can end up in a chunk, one folder deeper. */
function builtFile(part: 'main' | 'preload' | 'renderer', name: string): string {
  return join(app.getAppPath(), 'out', part, name)
}

function create(onGone: () => void, onLost: () => void): BrowserWindow {
  const window = new BrowserWindow({
    type: 'panel',
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    enableLargerThanScreen: true,
    roundedCorners: false,
    acceptFirstMouse: true,
    webPreferences: {
      preload: builtFile('preload', 'kliv.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
      partition: 'kliv'
    }
  })
  window.setAlwaysOnTop(true, 'screen-saver')
  window.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true
  })
  window.excludedFromShownWindowsMenu = true
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  const destroy = (): void => {
    if (!window.isDestroyed()) {
      window.destroy()
    }
  }
  window.webContents.on('render-process-gone', destroy)
  window.on('unresponsive', destroy)
  window.on('blur', () => {
    setTimeout(() => {
      if (!window.isDestroyed() && window.isVisible() && hasMouse && !window.isFocused()) {
        onLost()
      }
    }, BLUR_MS)
  })
  window.once('closed', () => {
    if (layer === window) {
      layer = null
      shownOn = null
      onGone()
    }
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/kliv.html`)
  } else {
    void window.loadFile(builtFile('renderer', 'kliv.html'))
  }
  return window
}

export function askLayer(): BrowserWindow | null {
  return layer && !layer.isDestroyed() ? layer : null
}

export function askDisplay(): Display | null {
  return shownOn
}

/** The Mac's own number of the layer, to leave it out of pictures. */
export function askLayerId(): number {
  const id = /^window:(\d+):/.exec(askLayer()?.getMediaSourceId() ?? '')
  return id ? Number(id[1]) : 0
}

/** The page is there and listens. */
export function askLayerAnswered(): void {
  whenReady?.()
  whenReady = null
}

function letGo(): void {
  hasMouse = false
  isCardOnly = false
  hot = null
  isHeld = false
  for (const timer of [goneTimer, backTimer]) {
    if (timer) {
      clearTimeout(timer)
    }
  }
  goneTimer = null
  backTimer = null
}

/** The layer's window, made and listening; null when its page does not answer. */
async function readyLayer(onGone: () => void, onLost: () => void): Promise<BrowserWindow | null> {
  if (unusedTimer) {
    clearTimeout(unusedTimer)
    unusedTimer = null
  }
  const existing = askLayer()
  const window = existing ?? create(onGone, onLost)
  layer = window
  if (!existing) {
    const answered = await new Promise<boolean>((resolve) => {
      whenReady = () => resolve(true)
      setTimeout(() => resolve(false), ANSWER_MS)
    })
    if (window.isDestroyed()) {
      return null
    }
    if (!answered) {
      window.destroy()
      return null
    }
  }
  return window
}

export async function showAskLayer(onGone: () => void, onLost: () => void): Promise<void> {
  letGo()
  const window = await readyLayer(onGone, onLost)
  if (!window) {
    return
  }
  if (window.isVisible()) {
    window.hide()
  }
  const point = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(point)
  shownOn = display
  window.setBounds(display.bounds)
  window.setIgnoreMouseEvents(false)
  window.webContents.send('kliv:start', {
    x: point.x - display.bounds.x,
    y: point.y - display.bounds.y,
    top: display.workArea.y - display.bounds.y
  })
  window.show()
  window.focus()
  hasMouse = true
}

/**
 * An agent's card of its own (kliv-call.ts): the page gets it while the layer is still hidden and over the whole
 * screen, places it, and keeps it as a card (keepAskCard), never taking his mouse or keys. While he uses Kliv the
 * page shows it in place. `using`: he has the layer now.
 */
export async function noteAskLayer(
  onGone: () => void,
  onLost: () => void
): Promise<{ page: Electron.WebContents; using: boolean } | null> {
  if (hasMouse && askLayer()?.isVisible()) {
    return { page: askLayer()!.webContents, using: true }
  }
  const window = await readyLayer(onGone, onLost)
  if (!window) {
    return null
  }
  letGo()
  window.hide()
  const point = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(point)
  shownOn = display
  window.setIgnoreMouseEvents(true)
  window.setBounds(display.bounds)
  return { page: window.webContents, using: false }
}

/** A plain click while Kliv is open is his: the layer lets that one click through, then takes the mouse back. */
export async function clickThrough(
  at: { x: number; y: number },
  pass: (point: { x: number; y: number }) => Promise<void>
): Promise<void> {
  const window = askLayer()
  if (!window || !shownOn || !hasMouse) {
    return
  }
  const point = { x: shownOn.bounds.x + at.x, y: shownOn.bounds.y + at.y }
  window.setIgnoreMouseEvents(true)
  await wait(THROUGH_MS)
  await pass(point)
  await wait(THROUGH_MS)
  if (!window.isDestroyed() && hasMouse) {
    window.setIgnoreMouseEvents(false)
    window.focus()
  }
}

/** He went to another app: the layer lets go of the mouse. A page that hangs is taken away. */
export function dropAskMouse(): void {
  const window = askLayer()
  if (!window || !hasMouse) {
    return
  }
  window.webContents.send('kliv:off')
  goneTimer ??= setTimeout(() => {
    if (!window.isDestroyed()) {
      window.destroy()
    }
  }, GONE_MS)
}

/** The guide's own cursor takes over: everything but its popup can be clicked. */
export function keepAskLayer(): void {
  letGo()
  const window = askLayer()
  window?.setIgnoreMouseEvents(true)
  window?.blur()
}

/** The answer card stays until he closes it, in a window only as big as the card. A see-through layer over the whole
 * screen that only lets the mouse through leaves the Mac without a cursor. */
export function keepAskCard(card: { x: number; y: number; width: number; height: number }): void {
  letGo()
  const window = askLayer()
  if (!window || !shownOn) {
    return
  }
  const { bounds } = shownOn
  const width = Math.min(bounds.width, Math.ceil(card.width) + CARD_EDGE * 2)
  const height = Math.min(bounds.height, Math.ceil(card.height) + CARD_EDGE * 2)
  const x = Math.round(Math.max(0, Math.min(bounds.width - width, card.x - CARD_EDGE)))
  const y = Math.round(Math.max(0, Math.min(bounds.height - height, card.y - CARD_EDGE)))
  isCardOnly = true
  // Off the screen first, as when it is put away: then the Mac gives the cursor to the app under it.
  window.hide()
  window.setIgnoreMouseEvents(false)
  window.setBounds({ x: bounds.x + x, y: bounds.y + y, width, height })
  window.webContents.send('kliv:kept', { x, y })
  backTimer = setTimeout(() => {
    backTimer = null
    if (!window.isDestroyed() && isCardOnly) {
      window.showInactive()
    }
  }, CARD_MS)
}

/** The guide waits for an answer: the keys go to its popup, the mouse stays his. */
export function focusAskLayer(): void {
  if (!backTimer) {
    askLayer()?.focus()
  }
}

/** The popup is done asking: the keys go back to the app he is in. */
export function releaseAskKeys(): void {
  const window = askLayer()
  if (window && !hasMouse && window.isFocused()) {
    window.blur()
  }
}

export function setAskHot(rect: typeof hot): void {
  hot = rect
}

/** Only over the popup or card the mouse is the layer's. Told from where the cursor is, whatever app is active. */
export function aimAskMouse(cursor: { x: number; y: number }): void {
  const window = askLayer()
  if (!window || !shownOn || hasMouse || isCardOnly || !window.isVisible()) {
    return
  }
  const x = cursor.x - shownOn.bounds.x
  const y = cursor.y - shownOn.bounds.y
  const isIn =
    hot !== null && x >= hot.x && y >= hot.y && x <= hot.x + hot.width && y <= hot.y + hot.height
  if (isIn !== isHeld) {
    isHeld = isIn
    window.setIgnoreMouseEvents(!isIn)
    window.webContents.send('kliv:held', isIn)
  }
}

export function hideAskLayer(): void {
  letGo()
  askLayer()?.hide()
  if (unusedTimer) {
    clearTimeout(unusedTimer)
  }
  unusedTimer = setTimeout(() => askLayer()?.destroy(), UNUSED_MS)
}

export function dropAskLayer(): void {
  askLayer()?.destroy()
}
