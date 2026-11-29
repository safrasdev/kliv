// The picture of one display, and the real edges of the places the AI named: native/kliv-screen.
import { app } from 'electron'
import { askDisplay } from './kliv-window'
import { spawn, type ChildProcess } from 'node:child_process'
import { dirname, join } from 'node:path'
import type { AskBox, AskFailure, AskPicture } from '../../shared/kliv'

const HELPER = 'kliv-screen'
const NO_PERMISSION = 5

function helperPath(): string {
  return app.isPackaged
    ? join(dirname(process.execPath), HELPER)
    : join(app.getAppPath(), 'native', 'kliv-screen', '.build', HELPER)
}

function run(
  args: string[],
  input: string
): Promise<{ code: number | null; out: Buffer; err: string }> {
  return new Promise((resolve) => {
    const child = spawn(helperPath(), args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const parts: Buffer[] = []
    let err = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), 7000)
    child.stdout.on('data', (part: Buffer) => parts.push(part))
    child.stderr.on('data', (part: Buffer) => {
      err = (err + part.toString()).slice(-200)
    })
    child.stdin.on('error', () => {})
    child.once('error', (error) => {
      clearTimeout(timer)
      resolve({ code: -1, out: Buffer.alloc(0), err: error.message })
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolve({ code, out: Buffer.concat(parts), err })
    })
    child.stdin.end(input)
  })
}

/** "<width> <height>\n" and then four bytes a pixel; null for anything else. */
export function readShot(out: Buffer): AskPicture | null {
  const end = out.subarray(0, 24).indexOf(10)
  const size = end > 0 ? /^(\d{1,5}) (\d{1,5})$/.exec(out.subarray(0, end).toString()) : null
  if (!size) {
    return null
  }
  const [width, height] = [Number(size[1]), Number(size[2])]
  const pixels = out.subarray(end + 1)
  return pixels.length === width * height * 4 && width > 0 && height > 0
    ? { width, height, pixels: new Uint8Array(pixels) }
    : null
}

/** Everything on the display except Kliv's own layer, so nothing has to blink away for the picture. */
export async function takeShot(
  displayId: number,
  windowId: number
): Promise<AskPicture | AskFailure> {
  const { code, out, err } = await run(['shot', String(displayId), String(windowId)], '')
  if (code === NO_PERMISSION) {
    return { error: 'no-permission' }
  }
  return (code === 0 && readShot(out)) || { error: err.trim() || 'No picture of the screen' }
}

type Frame = { x: number; y: number; width: number; height: number }

/** What the helper found, in thousandths of the display; the AI's own box where the Mac knows no better. */
export function readSnap(places: AskBox[], found: unknown, display: Frame): AskBox[] {
  return places.map((place, i) => {
    const real: unknown = Array.isArray(found) ? found[i] : null
    if (!Array.isArray(real) || real.length !== 4 || !real.every((n) => Number.isFinite(n))) {
      return place
    }
    const [x, y, w, h] = real as number[]
    return [
      ((x - display.x) / display.width) * 1000,
      ((y - display.y) / display.height) * 1000,
      (w / display.width) * 1000,
      (h / display.height) * 1000
    ]
  })
}

/** The places on the real buttons and fields under the layer. */
export async function snapPlaces(
  places: AskBox[],
  display: Frame,
  windowId: number
): Promise<AskBox[]> {
  if (places.length === 0) {
    return places
  }
  const boxes = places.map(([x, y, w, h]) => [
    display.x + (x / 1000) * display.width,
    display.y + (y / 1000) * display.height,
    (w / 1000) * display.width,
    (h / 1000) * display.height
  ])
  const { code, out } = await run(['snap', String(windowId)], JSON.stringify(boxes))
  if (code !== 0) {
    return places
  }
  try {
    return readSnap(places, JSON.parse(out.toString()), display)
  } catch {
    return places
  }
}

export type FrontWindow = { pid: number; app: string; windowId: number }

/** The ordinary window under the layer: the app he is in. */
type Bounds = { x: number; y: number; width: number; height: number }

/** With two displays the window in front must be on Kliv's display, or the guide works where no one can see it. */
export function frontArgs(layerId: number, on: Bounds | null): string[] {
  const box = on ? [on.x, on.y, on.width, on.height].map((n) => String(Math.round(n))) : []
  return ['front', String(layerId), ...box]
}

export async function frontWindow(layerId: number): Promise<FrontWindow | null> {
  const { code, out } = await run(frontArgs(layerId, askDisplay()?.bounds ?? null), '')
  try {
    const front = JSON.parse(out.toString()) as Partial<FrontWindow>
    return code === 0 && typeof front.pid === 'number' && typeof front.windowId === 'number'
      ? { pid: front.pid, windowId: front.windowId, app: String(front.app ?? '') }
      : null
  } catch {
    return null
  }
}

/** Can he see this window at this point, or is another one on top of it? True when it can not be told. */
export async function isWindowSeen(
  layerId: number,
  windowId: number,
  at: { x: number; y: number }
): Promise<boolean> {
  const { code, out } = await run(
    ['seen', String(layerId), String(windowId), String(Math.round(at.x)), String(Math.round(at.y))],
    ''
  )
  return code !== 0 || out.toString().trim() !== '0'
}

export type WindowWatch = {
  isSeen: (windowId: number, at: { x: number; y: number }) => Promise<boolean>
  stop: () => void
}

/** One helper that keeps answering "is this window on top here?" for a live guide. */
export function watchWindows(layerId: number): WindowWatch {
  const child = spawn(helperPath(), ['watch', String(layerId)], {
    stdio: ['pipe', 'pipe', 'ignore']
  })
  const waiting: ((seen: boolean) => void)[] = []
  let buffer = ''
  child.stdin.on('error', () => {})
  child.stdout.on('data', (data: Buffer) => {
    buffer += data.toString()
    for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
      waiting.shift()?.(buffer.slice(0, end).trim() !== '0')
      buffer = buffer.slice(end + 1)
    }
  })
  const gone = (): void => {
    for (const answer of waiting.splice(0)) {
      answer(true)
    }
  }
  child.once('exit', gone)
  child.once('error', gone)
  return {
    isSeen: (windowId, at) =>
      child.exitCode !== null || child.killed
        ? Promise.resolve(true)
        : new Promise((resolve) => {
            waiting.push(resolve)
            child.stdin.write(`${windowId} ${Math.round(at.x)} ${Math.round(at.y)}\n`)
          }),
    stop: () => {
      child.stdin.end()
      child.kill()
    }
  }
}

export function bringBack(pid: number): void {
  void run(['activate', String(pid)], '')
}

let scroller: ChildProcess | null = null
/** Accessibility is not granted: passing clicks and scrolls can not work until Kliv opens again. */
let noAccess = false
let tellNoAccess: () => void = () => {}

export function whenNoAccess(tell: () => void): void {
  tellNoAccess = tell
}

/** Kliv opened again: the user may have granted it meanwhile. */
export function resetAccess(): void {
  noAccess = false
}

function lostAccess(): void {
  if (!noAccess) {
    noAccess = true
    tellNoAccess()
  }
}

/** Started with the layer: the first scroll should not wait for it. */
export function startScroll(layerId: number): void {
  if (scroller || noAccess) {
    return
  }
  const child = spawn(helperPath(), ['scroll', String(layerId)], {
    stdio: ['pipe', 'ignore', 'ignore']
  })
  scroller = child
  child.stdin.on('error', () => {})
  const gone = (): void => {
    if (scroller === child) {
      scroller = null
    }
  }
  child.once('error', gone)
  child.once('exit', (code) => {
    gone()
    if (code === NO_PERMISSION) {
      lostAccess()
    }
  })
}

/** His scrolling goes to the window under the layer; nothing else does. */
export function passScroll(
  layerId: number,
  at: { x: number; y: number },
  dx: number,
  dy: number
): void {
  if (noAccess) {
    return
  }
  startScroll(layerId)
  scroller?.stdin?.write(`${at.x} ${at.y} ${dx} ${dy}\n`)
}

/** One click of his goes to the app under the layer, at this point of the screen. */
export async function passClick(at: { x: number; y: number }): Promise<void> {
  const { code } = await run(['click', String(Math.round(at.x)), String(Math.round(at.y))], '')
  if (code === NO_PERMISSION) {
    lostAccess()
  }
}

export function endScroll(): void {
  scroller?.stdin?.end()
  scroller = null
}
