// Kliv: shake the mouse anywhere on the Mac, draw, ask, and get the answer on the screen.
// At rest this only looks where the cursor is, a few times a second; faster while it moves.
import { app, clipboard, ipcMain, powerMonitor, screen, shell, systemPreferences, type WebContents } from 'electron'
import { ShakeDetector, isAskQuestion, type AskAnswer } from '../../shared/kliv'
import { askKliv, stopKlivAi, warmKlivAi } from './kliv-ai'
import { endGuide, isGuideOn, registerGuide, startGuide } from './kliv-guide'
import { calledAgent, detachKlivAsks, klivCalled, routeAsk, wireKlivCall, type Deliver, type KlivNote } from './kliv-call'
import type { Connected } from '../agents/store'
import { klivDriver } from './guide/guide-ai'
import { agentDriver } from './guide/guide-agent'
import {
  bringBack,
  endScroll,
  frontWindow,
  passClick,
  passScroll,
  resetAccess,
  snapPlaces,
  startScroll,
  takeShot,
  whenNoAccess
} from './kliv-screen'
import {
  aimAskMouse,
  askDisplay,
  askLayer,
  askLayerAnswered,
  askLayerId,
  clickThrough,
  dropAskLayer,
  dropAskMouse,
  focusAskLayer,
  hideAskLayer,
  keepAskCard,
  noteAskLayer,
  keepAskLayer,
  setAskHot,
  showAskLayer
} from './kliv-window'

const LOOK_STILL_MS = 120
const LOOK_MOVING_MS = 16
const MOVING_MS = 500
const REFOCUS_MS = 4000
const REFOCUS_MOST = 4
const PERMISSION_PAGES = {
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
}

const shake = new ShakeDetector()
let wanted = false
let locked = false
/** The layer has the mouse; it sees a shake itself. */
let isOpen = false
let timer: NodeJS.Timeout | null = null
let last = { x: 0, y: 0 }
let movedAt = 0
/** The app the layer was opened over. */
let openedOver = 0
let refocused: number[] = []
let isAppActive = false
/** Agents' cards that came while the live guide had the screen. */
let notesLater: KlivNote[] = []
/** He clicked through Kliv into an app: that app takes the keys for a moment, and Kliv stays open. */
let passingUntil = 0
const PASSING_MS = 1200

function look(): void {
  timer = null
  // With shake off the loop still runs while a guide or a card is on the screen: it is what lets the mouse reach
  // their popup.
  if (locked || isOpen || (!wanted && !askLayer()?.isVisible())) {
    return
  }
  const now = Date.now()
  const point = screen.getCursorScreenPoint()
  aimAskMouse(point)
  if (point.x !== last.x || point.y !== last.y) {
    last = point
    movedAt = now
    if (wanted && shake.feed(point.x, point.y, now)) {
      if (isGuideOn()) {
        endGuide()
      } else {
        open()
        return
      }
    }
  } else if (now - movedAt > MOVING_MS) {
    shake.reset()
  }
  timer = setTimeout(look, now - movedAt < MOVING_MS ? LOOK_MOVING_MS : LOOK_STILL_MS)
}

function watch(): void {
  shake.rest(Date.now())
  timer ??= setTimeout(look, LOOK_STILL_MS)
}

/** The layer goes. A click on it can make Kliv the active app; then the app they were in comes back. */
async function putAway(): Promise<void> {
  const front = isAppActive ? await frontWindow(askLayerId()) : null
  if (isOpen || isGuideOn()) {
    return
  }
  hideAskLayer()
  if (front && front.pid !== process.pid) {
    bringBack(front.pid)
  }
}

/** The AI stops; an agent still at work answers later, as a card. */
function stopAsking(): void {
  stopKlivAi()
  detachKlivAsks()
}

function close(): void {
  isOpen = false
  endScroll()
  endGuide()
  stopAsking()
  void putAway()
  watch()
}

/** The keys went elsewhere. The same app in front: they come back. Another one: he left. */
async function lost(): Promise<void> {
  const now = Date.now()
  refocused = refocused.filter((at) => now - at < REFOCUS_MS)
  const front = await frontWindow(askLayerId())
  if (!isOpen) {
    return
  }
  if (now < passingUntil) {
    openedOver = front?.pid ?? openedOver
    focusAskLayer()
    return
  }
  if (front && front.pid === openedOver && refocused.length < REFOCUS_MOST) {
    refocused.push(now)
    focusAskLayer()
  } else {
    dropAskMouse()
  }
}

function open(): void {
  resetAccess()
  isOpen = true
  openedOver = 0
  void showAskLayer(
    () => {
      isOpen = false
      endGuide()
      endScroll()
      stopAsking()
      watch()
    },
    () => void lost()
  )
    .then(async () => {
      if (isOpen) {
        startScroll(askLayerId())
        openedOver = (await frontWindow(askLayerId()))?.pid ?? 0
      }
    })
    .catch(close)
}

/** Shake on or off. Off only stops the shake: a guide or a card on the screen stays. */
function setWanted(on: boolean): void {
  wanted = on
  watch()
}

function isLayer(sender: WebContents): boolean {
  return askLayer()?.webContents === sender
}

/** The places in the answer, on the real buttons and fields where the Mac knows them. */
async function onRealThings({ blocks }: AskAnswer): Promise<AskAnswer> {
  const display = askDisplay()
  const places = blocks.flatMap((block) => (block.place ? [block.place] : []))
  if (!display || places.length === 0) {
    return { blocks }
  }
  const real = await snapPlaces(places, display.bounds, askLayerId())
  return {
    blocks: blocks.map((block) => (block.place ? { ...block, place: real.shift() ?? null } : block))
  }
}

/** The layer lets go of the mouse; Kliv's own cursor takes over. */
function guideStarts(question: unknown): void {
  if (!isAskQuestion(question) || isGuideOn()) {
    return
  }
  isOpen = false
  endScroll()
  stopAsking()
  keepAskLayer()
  watch()
  // The called agent drives the guide, else Kliv's own AI: the same guide either way.
  const called = calledAgent()
  startGuide(question, called ? agentDriver(called) : klivDriver, () => {
    void putAway()
    watch()
    const later = notesLater
    notesLater = []
    later.forEach((note) => void showNote(note))
  })
}

/** An agent put a card on his screen (kliv say without a question): shown without taking his mouse or keys. */
async function showNote(note: KlivNote): Promise<void> {
  if (isGuideOn()) {
    notesLater = [...notesLater, note].slice(-5)
    return
  }
  const shown = await noteAskLayer(
    () => {
      isOpen = false
      watch()
    },
    () => void lost()
  )
  shown?.page.send('kliv:note', { ...note, using: shown.using })
}

function registerLayer(): void {
  ipcMain.handle('kliv:shot', async (event) => {
    const display = askDisplay()
    return isLayer(event.sender) && display
      ? takeShot(display.id, askLayerId())
      : { error: 'No screen' }
  })
  ipcMain.handle('kliv:ask', async (event, question: unknown) => {
    if (!isLayer(event.sender) || !isAskQuestion(question)) {
      return { error: 'Not a question' }
    }
    try {
      return await onRealThings(
        await routeAsk(event.sender, question, () =>
          askKliv(question, (step) => event.sender.send('kliv:step', step))
        )
      )
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'It could not answer' }
    }
  })
  const on = (channel: string, run: (value: unknown) => void): void => {
    ipcMain.on(channel, (event, value: unknown) => {
      if (isLayer(event.sender)) {
        run(value)
      }
    })
  }
  on('klivGuide:start', guideStarts)
  registerGuide(on)
  on('kliv:ready', () => {
    askLayerAnswered()
    askLayer()?.webContents.send('kliv:who', klivCalled())
  })
  on('kliv:warm', () => {
    // A called agent answers from its own chat: Kliv's AI need not get ready.
    if (!klivCalled()) {
      warmKlivAi()
    }
  })
  on('kliv:stop', stopAsking)
  on('kliv:hot', (value) => {
    const rect = Array.isArray(value) ? value.map(Number) : []
    const [x, y, width, height] = rect
    setAskHot(rect.length === 4 && rect.every(Number.isFinite) ? { x, y, width, height } : null)
  })
  on('kliv:scroll', (value) => {
    const display = askDisplay()
    const move = Array.isArray(value) ? value.map(Number) : []
    if (isOpen && display && move.length === 4 && move.every(Number.isFinite)) {
      const [x, y, dx, dy] = move
      const { bounds } = display
      passScroll(askLayerId(), { x: bounds.x + x, y: bounds.y + y }, dx, dy)
    }
  })
  on('kliv:click', (value) => {
    const at = Array.isArray(value) ? value.map(Number) : []
    if (!isOpen || at.length !== 2 || !at.every(Number.isFinite)) {
      return
    }
    passingUntil = Date.now() + PASSING_MS
    void clickThrough({ x: at[0], y: at[1] }, passClick).then(async () => {
      openedOver = (await frontWindow(askLayerId()))?.pid ?? openedOver
    })
  })
  on('kliv:copy', (value) => clipboard.writeText(String(value).slice(0, 50_000)))
  on('kliv:openLink', (url) => {
    if (/^https?:\/\//i.test(String(url))) {
      void shell.openExternal(String(url))
    }
  })
  on('kliv:openPermission', (page) => {
    close()
    if (page === 'accessibility') {
      // Puts Kliv in the list, so the user only has to switch it on.
      systemPreferences.isTrustedAccessibilityClient(true)
    }
    void shell.openExternal(PERMISSION_PAGES[page === 'accessibility' ? 'accessibility' : 'screen'])
  })
  on('kliv:leave', (value) => {
    const { keep, card } = (value ?? {}) as { keep?: unknown; card?: unknown }
    const box = Array.isArray(card) ? card.map(Number) : []
    if (keep !== true || box.length !== 4 || !box.every(Number.isFinite)) {
      close()
      return
    }
    isOpen = false
    endScroll()
    stopAsking()
    const [x, y, width, height] = box
    keepAskCard({ x, y, width, height })
    watch()
  })
}

function watchMac(): void {
  app.on('did-become-active', () => {
    isAppActive = true
  })
  app.on('did-resign-active', () => {
    isAppActive = false
  })
  const closeShown = (): void => {
    if (askLayer()?.isVisible()) {
      close()
    }
  }
  const away = (): void => {
    locked = true
    closeShown()
  }
  const back = (): void => {
    locked = false
    if (wanted) {
      watch()
    }
  }
  powerMonitor.on('lock-screen', away)
  powerMonitor.on('suspend', away)
  powerMonitor.on('unlock-screen', back)
  powerMonitor.on('resume', back)
  screen.on('display-added', closeShown)
  screen.on('display-removed', closeShown)
  screen.on('display-metrics-changed', closeShown)
}

/** Shake to ask on or off (Settings). */
export function setShake(on: boolean): void {
  setWanted(on)
}

/** The shortcut: open Kliv where the cursor is, as a shake does. */
export function openKliv(): void {
  if (!locked && !isOpen) {
    if (isGuideOn()) {
      endGuide()
    }
    open()
  }
}

export function registerKliv(agents: () => Connected[], deliver: Deliver): void {
  if (process.platform !== 'darwin') {
    return
  }
  registerLayer()
  whenNoAccess(() => askLayer()?.webContents.send('kliv:needs', 'accessibility'))
  wireKlivCall(
    (name) => askLayer()?.webContents.send('kliv:who', name),
    (note) => void showNote(note),
    agents,
    undefined,
    deliver
  )
  watchMac()
  app.on('before-quit', () => {
    wanted = false
    stopKlivAi()
    dropAskLayer()
  })
}
