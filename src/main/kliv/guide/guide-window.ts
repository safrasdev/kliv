// The window the guide works in, through the computer-use helper (Kliv Helper): what is in it, where each thing is, and acting on
// it in the background. His real mouse never moves.
import { computerAction, computerSnapshot, computerWindowFrames } from '../../computer'
import type { AskBox } from '../../../shared/kliv'
import type { ScreenRect } from '../../../shared/kliv-guide'
import { findLine, readTree, type Target, type TreeLine } from './guide-tree'

const SETTLE_MS = 450
const PICTURE_EDGE = 1400
const SCROLLS = 8
/** Slow enough to be seen, fast enough not to wait for. */
const LETTER_MS = 24
const SEEN_LETTERS = 160
/** The field takes no text sent to it, only keys. */
const NEEDS_FRONT = /before retrying with --restore-window/i
const NOT_SETTABLE = /not settable|without --element-index/i

export type GuideWindow = {
  app: string
  pid: number
  windowId: number | null
  title: string
  lines: TreeLine[]
  focused: TreeLine | null
  isCut: boolean
}
export type Picture = { data: string; mime: string }
/** byPlace: only a spot was named; line is what lies there, e.g. the whole board around one square. */
export type Found = { line: TreeLine | null; rect: ScreenRect; byPlace?: boolean }

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Tells the agent-cursor layer to stay away: the guide shows its own cursor. */
let acting = 0
export const isGuideActing = (): boolean => acting > 0

export class GuideScreen {
  window: GuideWindow | null = null
  /** "pid:123" or a name. */
  app: string

  constructor(
    app: string,
    private windowId: number | null = null
  ) {
    this.app = app
  }

  /** The window in front, after something was opened. */
  go(pid: number, windowId: number): void {
    this.app = `pid:${pid}`
    this.windowId = windowId
    this.window = null
  }

  use(app: string): void {
    this.app = app
    this.windowId = null
    this.window = null
  }

  private target(): Record<string, unknown> {
    return { app: this.app, ...(this.windowId === null ? {} : { windowId: this.windowId }) }
  }

  async look(withPicture = false): Promise<{ window: GuideWindow; picture: Picture | null }> {
    const result = await this.snapshot(withPicture)
    const { snapshot, screenshot } = result
    this.window = {
      app: snapshot.app.name,
      pid: snapshot.app.pid,
      windowId: snapshot.window.id ?? null,
      title: snapshot.window.title,
      lines: readTree(snapshot.treeText),
      focused: null,
      isCut: snapshot.truncation?.truncated === true
    }
    this.window.focused =
      this.window.lines.find((line) => line.id === snapshot.focusedElementId) ?? null
    const picture = screenshot?.data
      ? { data: screenshot.data, mime: `image/${screenshot.format}` }
      : null
    return { window: this.window, picture }
  }

  private async snapshot(
    withPicture: boolean
  ): Promise<Awaited<ReturnType<typeof computerSnapshot>>> {
    const params = {
      ...this.target(),
      noScreenshot: !withPicture,
      ...(withPicture ? { screenshotFormat: 'jpeg', screenshotMaxEdge: PICTURE_EDGE } : {})
    }
    try {
      return await computerSnapshot(params)
    } catch (error) {
      // The window he started in is gone: whatever the app shows now.
      if (this.windowId === null) {
        throw error
      }
      this.windowId = null
      return computerSnapshot({ ...params, windowId: undefined })
    }
  }

  private frames(): ReturnType<typeof computerWindowFrames> {
    return this.window ? computerWindowFrames(this.window.pid, this.window.windowId) : null
  }

  /** On the screen, in screen points; null when it is scrolled away or has no size. */
  rectOf(id: number): ScreenRect | null {
    const frames = this.frames()
    const frame = frames?.frames.get(id)
    if (!frames || !frame) {
      return null
    }
    const [x, y, width, height] = frame
    const { window } = frames
    const left = Math.max(0, x)
    const top = Math.max(0, y)
    const right = Math.min(window.width, x + width)
    const bottom = Math.min(window.height, y + height)
    const isSeen =
      right - left > 4 && bottom - top > 4 && (bottom - top > height * 0.4 || height > 200)
    return isSeen
      ? { x: window.x + left, y: window.y + top, width: right - left, height: bottom - top }
      : null
  }

  /** A place in thousandths of the window. */
  rectOfPlace([x, y, w, h]: AskBox): ScreenRect | null {
    const window = this.frames()?.window
    return window
      ? {
          x: window.x + (x / 1000) * window.width,
          y: window.y + (y / 1000) * window.height,
          width: (w / 1000) * window.width,
          height: (h / 1000) * window.height
        }
      : null
  }

  /** The smallest named thing around a point. */
  lineAt(rect: ScreenRect): TreeLine | null {
    const [px, py] = [rect.x + rect.width / 2, rect.y + rect.height / 2]
    let best: { line: TreeLine; area: number } | null = null
    for (const line of this.window?.lines ?? []) {
      const at = this.rectOf(line.id)
      if (!at || px < at.x || py < at.y || px > at.x + at.width || py > at.y + at.height) {
        continue
      }
      const area = at.width * at.height
      if (!best || area <= best.area) {
        best = { line, area }
      }
    }
    return best?.line ?? null
  }

  find(target: Target): TreeLine | null {
    return findLine(this.window?.lines ?? [], target, (id) => this.rectOf(id) !== null)
  }

  /** The thing on the screen, scrolled to when it is further down. */
  async bring(target: Target): Promise<Found | null> {
    if (!this.window) {
      await this.look()
    }
    let line = this.find(target)
    if (!line) {
      await this.look()
      line = this.find(target)
    }
    if (!line) {
      return null
    }
    const rect = this.rectOf(line.id)
    if (rect) {
      return { line, rect }
    }
    if (/scroll to visible/i.test(line.text)) {
      await this.act('performSecondaryAction', {
        elementIndex: line.id,
        action: 'scroll to visible'
      })
        .then(() => this.look())
        .catch(() => {})
    }
    for (let turn = 0; turn < SCROLLS; turn += 1) {
      const now = this.find({ text: target.text ?? line.text, role: target.role })
      const seen = now ? this.rectOf(now.id) : null
      if (now && seen) {
        return { line: now, rect: seen }
      }
      const frames = this.frames()
      const frame = now ? frames?.frames.get(now.id) : null
      if (!frames || !frame) {
        return null
      }
      await this.scroll(frame[1] < 0 ? 'up' : 'down', 0.7)
    }
    return null
  }

  async scroll(direction: 'up' | 'down' | 'left' | 'right', pages: number): Promise<void> {
    const window = this.frames()?.window
    if (window) {
      const at = { x: Math.round(window.width * 0.55), y: Math.round(window.height * 0.6) }
      await this.act('scroll', { ...at, direction, pages })
    }
    await this.look()
  }

  /** Returns where and how it was pressed. */
  async click(line: TreeLine | null, rect: ScreenRect): Promise<string> {
    const window = this.frames()?.window
    const how = await this.act(
      'click',
      line
        ? { elementIndex: line.id }
        : {
            x: Math.round(rect.x + rect.width / 2 - (window?.x ?? 0)),
            y: Math.round(rect.y + rect.height / 2 - (window?.y ?? 0))
          }
    )
    await wait(SETTLE_MS)
    await this.look()
    const at = [rect.x + rect.width / 2, rect.y + rect.height / 2].map(Math.round).join(',')
    return `${line ? `thing ${line.id}` : 'spot'} at ${at} in ${this.window?.app ?? ''}: ${how}`
  }

  /** Returns what the AI should know about how it went, or ''. */
  async type(line: TreeLine | null, text: string, replace: boolean): Promise<string> {
    const elementIndex = line?.id
    if (replace && elementIndex !== undefined) {
      await this.act('setValue', { elementIndex, value: '' }).catch(() => {})
    }
    const letters = { text, ...(text.length <= SEEN_LETTERS ? { charDelayMs: LETTER_MS } : {}) }
    let told = ''
    try {
      await this.act('typeText', {
        ...(elementIndex === undefined ? {} : { elementIndex }),
        ...letters
      })
    } catch (error) {
      // Some fields (a note in Notes) take no text sent to them: put the cursor in, then type like a keyboard.
      if (elementIndex === undefined || !NOT_SETTABLE.test(String(error))) {
        throw error
      }
      if (this.window?.focused?.id !== elementIndex) {
        await this.act('click', { elementIndex })
        await wait(SETTLE_MS)
      }
      await this.act('typeText', letters)
      told = replace ? 'Typed where the cursor was in that field; what was there before stays.' : ''
    }
    await this.look()
    return told
  }

  async key(key: string): Promise<void> {
    await this.act(key.includes('+') ? 'hotkey' : 'pressKey', { key })
    await wait(SETTLE_MS)
    await this.look()
  }

  private async act(
    method: Parameters<typeof computerAction>[0],
    params: Record<string, unknown>
  ): Promise<string> {
    acting += 1
    try {
      const send = (front: boolean): ReturnType<typeof computerAction> =>
        computerAction(method, {
          ...this.target(),
          noScreenshot: true,
          ...params,
          ...(front ? { restoreWindow: true } : {})
        })
      // A press that opens a menu or a window, or keys for a window behind others, go with the app brought to the
      // front (by default: the user is watching). Everything else stays in the background.
      const { action } = await send(false).catch((error: unknown) => {
        if (!NEEDS_FRONT.test(String(error))) {
          throw error
        }
        return send(true)
      })
      const check = action?.verification
      const seen = check?.state === 'unverified' ? check.reason : (check?.state ?? '')
      return `${action?.path ?? ''} ${action?.delivery ?? ''} ${seen}`
    } finally {
      acting -= 1
    }
  }
}
