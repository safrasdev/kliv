// A live guide belongs to the window it works in: when another window covers that one where Kliv's
// cursor is, the cursor and its popup step away, a small note says where Kliv is, and the keys go back to him.
import type { WebContents } from 'electron'
import { watchWindows, type WindowWatch } from '../kliv-screen'

const LOOK_MS = 400

export type GuideTarget = { windowId: number | null; app: string; pid: number } | null

export class GuideAway {
  private watch: WindowWatch | null = null
  private timer: NodeJS.Timeout | null = null
  private told = ''
  isAway = false

  constructor(
    private readonly layer: WebContents,
    private readonly layerId: number,
    private readonly where: () => {
      target: GuideTarget
      at: { x: number; y: number }
      isWaiting: boolean
    },
    private readonly changed: (isAway: boolean, isWaiting: boolean) => void
  ) {}

  start(): void {
    this.watch ??= watchWindows(this.layerId)
    this.timer ??= setInterval(() => void this.look(), LOOK_MS)
  }

  private async look(): Promise<void> {
    const { target, at, isWaiting } = this.where()
    if (!this.watch || !target?.windowId) {
      return
    }
    const isAway = !(await this.watch.isSeen(target.windowId, at))
    const told = `${isAway} ${isWaiting} ${target.app}`
    if (told === this.told || this.layer.isDestroyed()) {
      return
    }
    const wasAway = this.isAway
    this.told = told
    this.isAway = isAway
    this.layer.send('klivGuide:away', { isAway, isWaiting, app: target.app })
    if (wasAway !== isAway) {
      this.changed(isAway, isWaiting)
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
    }
    this.timer = null
    this.watch?.stop()
    this.watch = null
  }
}
