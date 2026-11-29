// Pressing beside a small answer that hangs on the cursor: a click copies it, a drawing sends it away.
import type { AskAnswerView } from './ask-answer'
import type { AskInk } from './ask-ink'
import type { Point } from './ask-pen'

const FAR = 6

export class AskTap {
  private at: Point | null = null

  constructor(
    private readonly view: AskAnswerView,
    private readonly ink: AskInk
  ) {}

  /** True when there is such an answer; nothing is drawn yet. */
  down(x: number, y: number): boolean {
    this.at = this.view.hangs ? { x, y } : null
    return this.at !== null
  }

  move(x: number, y: number): void {
    if (this.at && Math.hypot(x - this.at.x, y - this.at.y) > FAR) {
      const { at } = this
      this.at = null
      this.ink.clear()
      this.view.clearTag()
      this.ink.begin(at.x, at.y)
    }
  }

  /** True when it was a click. */
  up(): boolean {
    const isClick = this.at !== null
    this.at = null
    if (isClick) {
      this.view.copyTag()
    }
    return isClick
  }

  forget(): void {
    this.at = null
  }
}
