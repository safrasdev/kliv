// What the guide can do with its cursor, one action at a time, always in front of his eyes and inside the rules.
import { execFile } from 'node:child_process'
import { shell } from 'electron'
import { readAskAnswer, type AskBlock, type AskBox } from '../../../shared/kliv'
import { GUIDE_MARKS, type GuideMark, type ScreenRect } from '../../../shared/kliv-guide'
import {
  Heard,
  changesSetting,
  isHandsOff,
  isSecretField,
  riskOfKey,
  riskOfPress
} from './guide-guard'
import { frontWindow } from '../kliv-screen'
import type { ToolResult } from './guide-mcp'
import type { GuideStage } from './guide-stage'
import { newLines, shortTree, type Target, type TreeLine } from './guide-tree'
import type { Found, GuideScreen, GuideWindow } from './guide-window'

/** A changed window this small is sent whole, with fresh numbers. */
const WHOLE = 7000
const OPEN_MS = 1600
const MOST_FRESH = 1200

type Args = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

export const targetOf = (args: Args): Target => ({
  id: typeof args.id === 'number' ? args.id : undefined,
  text: str(args.text) || undefined,
  role: str(args.role) || undefined
})

export function markOf(value: unknown): GuideMark {
  return GUIDE_MARKS.find((mark) => mark === value) ?? 'point'
}

export function blocksOf(text: string): AskBlock[] {
  return text.trim() ? readAskAnswer(text).blocks : []
}

const placeOf = (value: unknown): AskBox | null =>
  Array.isArray(value) &&
  value.length === 4 &&
  value.every((n) => Number(n) >= 0 && Number(n) <= 1000)
    ? (value.map(Number) as AskBox)
    : null

const nameOf = (line: TreeLine): string =>
  line.text.replace(/,? Secondary Actions:.*$/i, '').slice(0, 80)

export class GuideWork {
  private isStopped = false
  /** For the log. */
  lastDone = ''
  private pressedSpot = false
  /** What he said in this guide: a press he asked for needs no question. */
  readonly heard = new Heard()
  /** A word for the AI about the last action. */
  private told = ''
  /** The list as the AI has it. */
  private known: GuideWindow | null = null

  constructor(
    readonly screen: GuideScreen,
    readonly stage: GuideStage,
    private readonly layerId: number
  ) {}

  stop(): void {
    this.isStopped = true
  }

  private check(): void {
    if (this.isStopped) {
      throw new Error('He stopped the guide.')
    }
  }

  /** Where the thing is now; null when nothing was named. */
  async find(args: Args): Promise<Found | null> {
    const target = targetOf(args)
    const place = placeOf(args.place)
    if (target.id === undefined && !target.text && !place) {
      return null
    }
    const found = target.id !== undefined || target.text ? await this.screen.bring(target) : null
    if (found) {
      return found
    }
    const rect = place ? this.screen.rectOfPlace(place) : null
    if (rect) {
      return { line: this.screen.lineAt(rect), rect, byPlace: true }
    }
    throw new Error(`"${target.text ?? target.id}" is not on the screen. Look again.`)
  }

  async working(note: string, rect: ScreenRect | null): Promise<void> {
    await this.stage.show({ mode: 'work', blocks: blocksOf(note), rect })
  }

  /** He says yes or no, before anything that can not be taken back. */
  private async allow(what: string, rect: ScreenRect | null): Promise<void> {
    const { isYes, said } = await this.stage.confirm(what, rect)
    this.check()
    if (!isYes) {
      const heard = said ? ` He said: ${said}` : ''
      throw new Error(`He did not allow it.${heard} Do not try it another way.`)
    }
  }

  private inBounds(label: string): void {
    const app = this.screen.window?.app ?? ''
    if (isHandsOff(app)) {
      throw new Error(`Kliv only looks at ${app}: the user works in it themselves.`)
    }
    if (changesSetting(app, label)) {
      throw new Error(
        'Kliv opens and reads System Settings but never changes a setting: point at it and tell the user to switch it themselves.'
      )
    }
  }

  async click(args: Args): Promise<void> {
    const found = await this.find(args)
    if (!found) {
      throw new Error('Say what to press.')
    }
    const label = found.line?.text ?? ''
    this.inBounds(label)
    // What can not be read can not be judged, so he is asked.
    const risk = found.line ? riskOfPress(label) : str(args.note) || 'press here'
    const note = str(args.note) || (found.line ? nameOf(found.line) : '')
    const isAsked = this.heard.asked(args.asked)
    await (risk && !isAsked ? this.allow(risk, found.rect) : this.working(note, found.rect))
    this.check()
    this.stage.press()
    // Pressing the thing itself would press its middle, not the spot.
    this.pressedSpot = found.byPlace === true
    this.lastDone = await this.screen.click(found.byPlace ? null : found.line, found.rect)
    const to = found.byPlace ? placeOf(args.to) : null
    if (to) {
      await this.pressTo(to, note, isAsked)
    }
  }

  /** The second spot of one move, judged like any other press. */
  private async pressTo(place: AskBox, note: string, isAsked: boolean): Promise<void> {
    const rect = this.screen.rectOfPlace(place)
    if (!rect) {
      throw new Error('The second spot is not on the screen.')
    }
    const line = this.screen.lineAt(rect)
    this.inBounds(line?.text ?? '')
    const risk = line ? riskOfPress(line.text) : note || 'press here'
    await (risk && !isAsked ? this.allow(risk, rect) : this.working(note, rect))
    this.check()
    this.stage.press()
    this.lastDone += `; then ${await this.screen.click(null, rect)}`
  }

  async type(args: Args): Promise<void> {
    const value = str(args.value)
    const found = await this.find(args)
    const line = found?.line ?? this.screen.window?.focused ?? null
    const label = line?.text ?? ''
    this.inBounds(label)
    if (isSecretField(label)) {
      throw new Error('That is a secret field: tell them to type it themselves.')
    }
    if (!line && !found) {
      throw new Error('Say which field to type in.')
    }
    await this.working(str(args.note) || `Typing “${value.slice(0, 60)}”`, found?.rect ?? null)
    this.check()
    this.stage.press()
    this.told = await this.screen.type(line, value, args.add !== true)
  }

  async key(args: Args): Promise<void> {
    const key = str(args.key) || str(args.value)
    const focused = this.screen.window?.focused?.text ?? ''
    this.inBounds(focused)
    const risk = riskOfKey(key, focused)
    const isAsked = this.heard.asked(args.asked)
    await (risk && !isAsked ? this.allow(risk, null) : this.working(str(args.note) || key, null))
    this.check()
    await this.screen.key(key)
  }

  async scroll(args: Args): Promise<void> {
    const direction = str(args.direction) || str(args.value)
    const way = (['up', 'down', 'left', 'right'] as const).find((one) => one === direction)
    await this.screen.scroll(way ?? 'down', Math.min(5, Number(args.pages) || 1))
  }

  async open(args: Args): Promise<void> {
    const what = (str(args.what) || str(args.value)).trim()
    const isWeb = /^https?:\/\//i.test(what) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(what)
    await this.working(str(args.note) || `Opening ${what.slice(0, 60)}`, null)
    if (!isWeb) {
      if (isHandsOff(what) || !/^[\w .+&-]{2,60}$/.test(what)) {
        throw new Error('That app can not be opened.')
      }
      await new Promise<void>((resolve, reject) =>
        execFile('/usr/bin/open', ['-a', what], (error) =>
          error ? reject(new Error(`There is no app called ${what}.`)) : resolve()
        )
      )
    } else {
      const url = new URL(/^https?:/i.test(what) ? what : `https://${what}`)
      if (url.search.length > 90) {
        await this.allow(`Open ${url.href.slice(0, 200)}`, null)
      }
      await shell.openExternal(url.href)
    }
    await new Promise((resolve) => setTimeout(resolve, OPEN_MS))
    this.check()
    await this.follow()
    await this.screen.look()
  }

  /** The window that is in front now. */
  private async follow(): Promise<void> {
    const front = await frontWindow(this.layerId)
    if (front && front.pid !== this.screen.window?.pid) {
      this.screen.go(front.pid, front.windowId)
    }
  }

  /** One action of a step. */
  async act(action: Args): Promise<void> {
    this.check()
    const run = {
      click: this.click,
      type: this.type,
      key: this.key,
      scroll: this.scroll,
      open: this.open
    }
    const name = str(action.do)
    if (!(name in run)) {
      throw new Error(`There is no action ${name}.`)
    }
    await run[name as keyof typeof run].call(this, action)
  }

  /** The AI was sent all of this window's list. */
  knows(window: GuideWindow | null): void {
    this.known = window
  }

  private knownLines(window: GuideWindow): readonly TreeLine[] | null {
    const isSame = this.known?.pid === window.pid && this.known.windowId === window.windowId
    return isSame ? (this.known?.lines ?? null) : null
  }

  async look(args: Args): Promise<ToolResult> {
    if (str(args.app)) {
      this.screen.use(str(args.app))
    } else {
      await this.follow()
    }
    const find = str(args.find)
    const { window, picture } = await this.screen.look(args.picture === true)
    const head = `${window.app}, window "${window.title}"${window.isCut ? ' (very long, use find)' : ''}`
    const known = this.knownLines(window)
    if (!find) {
      this.known = window
    }
    // The list it has is not sent again beside a picture: every later step would read it once more.
    if (picture && known && !find) {
      const fresh = shortTree(newLines(known, window.lines))
      return { text: `${head}\n${fresh ? `New or changed:\n${fresh}` : 'Same list.'}`, picture }
    }
    return { text: `${head}\n${shortTree(window.lines, find)}`, picture }
  }

  /** What an action changed, short. */
  async changed(before: readonly TreeLine[], title: string): Promise<ToolResult> {
    const window = this.screen.window
    if (!window) {
      return { text: 'Done.' }
    }
    const whole = shortTree(window.lines)
    const head = window.title === title ? 'Done.' : `Done. Now in ${window.app}, "${window.title}".`
    const known = this.knownLines(window)
    this.known = window
    if (whole.length <= WHOLE) {
      return { text: `${head}\n${whole}` }
    }
    const fresh = newLines(known ?? before, window.lines)
    if (!known) {
      this.known = null
    }
    if (fresh.length === 0) {
      return { text: `${head} Nothing new to see.` }
    }
    const list = shortTree(fresh)
    if (list.length > WHOLE) {
      this.known = null
    }
    return {
      text:
        list.length <= WHOLE
          ? `${head} New or changed:\n${list}`
          : `${head} Much changed:\n${list.slice(0, WHOLE)}\n… look for the rest`
    }
  }

  /** A tool that acts, and what came of it. */
  async tool(name: string, args: Args): Promise<ToolResult> {
    this.lastDone = ''
    this.told = ''
    this.pressedSpot = false
    const before = this.screen.window?.lines ?? []
    const title = this.screen.window?.title ?? ''
    await this.act({ ...args, do: name })
    if (!this.pressedSpot) {
      const result = await this.changed(before, title)
      return this.told ? { ...result, text: `${this.told}\n${result.text}` } : result
    }
    // A spot has no words: the picture tells what came of it, and of the list only what is new.
    const { window, picture } = await this.screen.look(true)
    const known = this.knownLines(window)
    const all = shortTree(newLines(known ?? before, window.lines))
    const fresh = all.slice(0, MOST_FRESH)
    this.known = known && all === fresh ? window : null
    const head = window.title === title ? 'Done.' : `Done. Now in ${window.app}, "${window.title}".`
    return { text: fresh ? `${head} New:\n${fresh}` : head, picture }
  }
}
