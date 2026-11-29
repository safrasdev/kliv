// The guide's cursor and popup on the layer: shown from here, answered from there.
import { screen, type BrowserWindow, type Display } from 'electron'
import { bringBack } from '../kliv-screen'
import { GuideAway, type GuideTarget } from './guide-away'
import { readAskAnswer } from '../../../shared/kliv'
import { isWindowSeen } from '../kliv-screen'
import type { AskBlock } from '../../../shared/kliv'
import {
  saysOkay,
  type GuideMark,
  type GuideMode,
  type GuideReply,
  type GuideShow,
  type ScreenRect
} from '../../../shared/kliv-guide'

/** A layer that is slow to draw never holds the work up. */
const DRAWN_MS = 3000

export type Scene = {
  mode: GuideMode
  blocks: AskBlock[]
  /** In screen points. */
  rect?: ScreenRect | null
  mark?: GuideMark
  step?: string | null
  okay?: string
  hint?: string
}

/** The app whose window is under other windows at a spot, or null when he can see it there. */
export function hiddenIn(
  layerId: number,
  window: () => { app: string; windowId: number | null } | null
): (rect: ScreenRect) => Promise<string | null> {
  return async (rect) => {
    const now = window()
    if (!now?.windowId) {
      return null
    }
    const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    return (await isWindowSeen(layerId, now.windowId, middle)) ? null : now.app
  }
}

export type StageHost = {
  layer: BrowserWindow
  display: Display
  layerId: number
  focus: () => void
  release: () => void
}

/** A yes or no he does not give in time is a no. */
const CONFIRM_MS = 4 * 60_000

export class GuideStage {
  private lastId = 0
  private readonly drawn = new Map<number, () => void>()
  private answered: ((reply: GuideReply) => void) | null = null
  /** Said while the popup was still opening. */
  private early: GuideReply | null = null
  private canAnswer = false
  /** Where the cursor stands, in screen points: where he was when it began, then the last thing it showed. */
  private point = screen.getCursorScreenPoint()
  private mode: Scene['mode'] = 'work'
  private away: GuideAway | null = null
  private target: () => GuideTarget = () => null

  private readonly layer: BrowserWindow
  private readonly display: Display
  private readonly focus: () => void
  private readonly release: () => void
  private readonly layerId: number

  constructor(
    host: StageHost,
    /** The app whose window is under other windows at this spot, or null when he can see it there. */
    private readonly hiddenAt: (rect: ScreenRect) => Promise<string | null>
  ) {
    this.layer = host.layer
    this.display = host.display
    this.focus = host.focus
    this.release = host.release
    this.layerId = host.layerId
  }

  /** He says yes or no, before anything that can not be taken back. A typed or spoken "yes" counts too. */
  async confirm(what: string, rect: ScreenRect | null): Promise<{ isYes: boolean; said: string }> {
    await this.show({
      mode: 'confirm',
      blocks: readAskAnswer(`Shall I do this?\n\n**${what}**`).blocks,
      rect,
      mark: rect ? 'circle' : 'point',
      okay: 'Yes',
      hint: ''
    })
    const reply = await this.next(CONFIRM_MS)
    const said = reply?.kind === 'text' ? reply.text : ''
    return { isYes: reply?.kind === 'okay' || (said !== '' && saysOkay(said)), said }
  }

  /** Resolves when the cursor is there and the popup is open. */
  async show(scene: Scene): Promise<void> {
    if (this.layer.isDestroyed()) {
      return
    }
    // Working behind his other windows: the cursor does not fly onto what he sees, it says where it works.
    const hidden = scene.rect ? await this.hiddenAt(scene.rect) : null
    if (hidden) {
      const [first, ...rest] = scene.blocks
      const said = first?.kind === 'text' ? { ...first, text: `${hidden}: ${first.text}` } : first
      scene = { ...scene, rect: null, mark: 'point', blocks: said ? [said, ...rest] : scene.blocks }
    }
    if (scene.rect) {
      this.point = {
        x: scene.rect.x + scene.rect.width / 2,
        y: scene.rect.y + scene.rect.height / 2
      }
    }
    this.mode = scene.mode
    this.early = null
    this.canAnswer = scene.mode !== 'work'
    this.lastId += 1
    const id = this.lastId
    const { bounds } = this.display
    const show: GuideShow = {
      id,
      mode: scene.mode,
      blocks: scene.blocks,
      rect: scene.rect
        ? { ...scene.rect, x: scene.rect.x - bounds.x, y: scene.rect.y - bounds.y }
        : null,
      mark: scene.mark ?? 'point',
      step: scene.step ?? null,
      okay: scene.okay ?? 'Got it',
      hint: scene.hint ?? 'Ask a doubt'
    }
    const done = new Promise<void>((resolve) => {
      this.drawn.set(id, resolve)
      setTimeout(resolve, DRAWN_MS)
    })
    this.layer.webContents.send('klivGuide:show', show)
    if ((scene.mode === 'wait' || scene.mode === 'confirm') && !this.away?.isAway) {
      this.focus()
    } else {
      this.release()
    }
    await done
    this.drawn.delete(id)
  }

  /** The window it works in: when another covers it where the cursor is, Kliv steps away (guide-away.ts). */
  follow(target: () => GuideTarget): void {
    this.target = target
    this.away ??= new GuideAway(
      this.layer.webContents,
      this.layerId,
      () => ({
        target: this.target(),
        at: this.point,
        isWaiting: this.mode === 'wait' || this.mode === 'confirm'
      }),
      (isAway, isWaiting) => (isAway ? this.release() : isWaiting ? this.focus() : undefined)
    )
    this.away.start()
  }

  /** He clicked the note: the window Kliv works in comes to the front. */
  front(): void {
    const target = this.target()
    if (target) {
      bringBack(target.pid)
    }
  }

  press(): void {
    if (!this.layer.isDestroyed()) {
      this.layer.webContents.send('klivGuide:press')
    }
  }

  end(): void {
    this.away?.stop()
    if (!this.layer.isDestroyed()) {
      this.layer.webContents.send('klivGuide:end')
    }
    this.reply({ kind: 'stop' })
  }

  isDrawn(id: number): void {
    this.drawn.get(id)?.()
  }

  /** The next thing he says; a newer wait replaces an older one. */
  next(limitMs?: number): Promise<GuideReply | null> {
    const { early } = this
    if (early) {
      this.early = null
      return Promise.resolve(early)
    }
    return new Promise((resolve) => {
      const timer = limitMs ? setTimeout(() => finish(null), limitMs) : null
      const finish = (reply: GuideReply | null): void => {
        if (timer) {
          clearTimeout(timer)
        }
        if (this.answered === finish) {
          this.answered = null
        }
        resolve(reply)
      }
      this.answered?.({ kind: 'stop' })
      this.answered = finish
    })
  }

  reply(reply: GuideReply): void {
    if (this.answered) {
      this.answered(reply)
    } else if (this.canAnswer) {
      this.early = reply
    }
  }
}
