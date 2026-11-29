// How the cursor and the bar move: springs, and one draw loop that stops by itself when everything stands still.
import { BLOB_HEIGHT, BLOB_WIDTH, createBlob, type Blob } from './ask-blob'
import { clamp } from './ask-place'
import type { Point } from './ask-pen'

export type BarMode = 'bar' | 'thinking'

const BAR_HALF = 160
const THINKING_HALF = 34
const STEP_HALF = 104
const BAR_HALF_HEIGHT = 22
const STEP = 0.008
export const BAR_REACH = 400

type Spring = { at: number; speed: number }
type Tail = { x: number; y: number; sideX: number; sideY: number }

function pull(spring: Spring, to: number, stiff: number, damp: number): void {
  spring.speed += ((to - spring.at) * stiff - spring.speed * damp) * STEP
  spring.at += spring.speed * STEP
}

const isMoving = (spring: Spring, low: number): boolean => Math.abs(spring.speed) > low

export class AskMotion {
  isOn = false
  isBarOpen = false
  mode: BarMode = 'bar'
  cursor: Point = { x: 0, y: 0 }
  flow = 0
  /** How far to the right of the cursor something hangs. */
  reach = BAR_REACH
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#blob')!
  private readonly bar = document.querySelector<HTMLElement>('#bar')!
  private readonly dots = document.querySelector<HTMLElement>('#dots')!
  private readonly blob: Blob | null = createBlob(this.canvas)
  private readonly grow: Spring = { at: 0, speed: 0 }
  private readonly open: Spring = { at: 0, speed: 0 }
  private readonly half: Spring = { at: BAR_HALF, speed: 0 }
  private readonly lagX: Spring = { at: 0, speed: 0 }
  private readonly lagY: Spring = { at: 0, speed: 0 }
  private readonly flipX: Spring = { at: 1, speed: 0 }
  private readonly flipY: Spring = { at: 1, speed: 0 }
  private step = ''
  private awake = 0
  private before = 0
  private frame = 0

  /** Something else that needs the loop: the line being drawn. */
  constructor(private readonly onFrame: () => boolean) {}

  resize(): void {
    this.blob?.resize()
    this.wake()
  }

  /** Where something that hangs on the cursor is now: a hair behind it, on the side with room. */
  get tail(): Tail {
    return { x: this.lagX.at, y: this.lagY.at, sideX: this.flipX.at, sideY: this.flipY.at }
  }

  /** A few words beside the dots, while it thinks. */
  say(step: string): void {
    this.step = step
    const words = this.dots.querySelector('span')
    if (words) {
      words.textContent = step
    }
    this.wake()
  }

  /** The cursor stands here; the bar does not fly in from where it was last time. */
  put(at: Point): void {
    this.cursor = at
    Object.assign(this.lagX, { at: at.x, speed: 0 })
    Object.assign(this.lagY, { at: at.y, speed: 0 })
    Object.assign(this.grow, { at: 0, speed: 9 })
    Object.assign(this.open, { at: 0, speed: 0 })
    this.wake(1.6)
  }

  wake(seconds = 1.2): void {
    this.awake = Math.max(this.awake, seconds)
    if (!this.frame) {
      this.before = performance.now()
      this.frame = requestAnimationFrame(this.tick)
    }
  }

  private readonly tick = (now: number): void => {
    this.frame = 0
    const seconds = Math.min(0.034, Math.max(0.001, (now - this.before) / 1000))
    this.before = now
    this.awake -= seconds
    const flipX = this.cursor.x > innerWidth - this.reach ? -1 : 1
    const flipY = this.cursor.y > innerHeight - 110 ? -1 : 1
    const isOpen = this.isOn && this.isBarOpen
    for (let time = 0; time < seconds; time += STEP) {
      pull(this.grow, this.isOn ? 1 : 0, 190, this.isOn ? 13 : 24)
      pull(this.open, isOpen ? 1 : 0, 210, isOpen ? 17 : 23)
      pull(
        this.half,
        this.mode === 'bar' ? BAR_HALF : this.step ? STEP_HALF : THINKING_HALF,
        230,
        22
      )
      pull(this.lagX, this.cursor.x, 260, 23)
      pull(this.lagY, this.cursor.y, 260, 23)
      pull(this.flipX, flipX, 120, 19)
      pull(this.flipY, flipY, 120, 19)
    }
    const isThinking = this.mode === 'thinking' && this.isOn
    this.flow += seconds * (isThinking ? 4 : clamp(this.awake, 0, 1) * 1.2)
    this.draw()
    const isBusy = this.onFrame()
    if (
      this.awake > 0 ||
      isBusy ||
      isThinking ||
      isMoving(this.open, 0.02) ||
      isMoving(this.grow, 0.02) ||
      isMoving(this.half, 0.5) ||
      isMoving(this.flipX, 0.02) ||
      isMoving(this.flipY, 0.02) ||
      isMoving(this.lagX, 2) ||
      isMoving(this.lagY, 2)
    ) {
      this.frame = requestAnimationFrame(this.tick)
    }
  }

  private draw(): void {
    const { x, y } = this.cursor
    const open = clamp(this.open.at, 0, 1.2)
    const isBar = open > 0.015
    const half = Math.max(0.01, 3 + (this.half.at - 3) * open)
    const halfHeight = Math.max(0.01, 3 + (BAR_HALF_HEIGHT - 3) * clamp(open * 1.35, 0, 1))
    const barX = this.lagX.at - x + this.flipX.at * (28 + half) * open
    const barY = this.lagY.at - y + this.flipY.at * 44 * open
    const pour = Math.sin(Math.PI * clamp(open, 0, 1))
    const speed = Math.hypot(this.lagX.speed, this.lagY.speed)
    this.canvas.style.translate = `${x - BLOB_WIDTH / 2}px ${y - BLOB_HEIGHT / 2}px`
    this.blob?.draw({
      bar: [barX, barY],
      half: isBar ? [half, halfHeight] : [0.01, 0.01],
      grow: Math.max(0, this.grow.at),
      melt: isBar ? 12 + 22 * clamp(pour + speed / 900, 0, 1) : 0.5,
      drop: isBar ? pour * 9 : 0,
      flow: this.flow
    })
    const shown = clamp((open - 0.55) * 3, 0, 1)
    const place = {
      width: `${half * 2}px`,
      translate: `${x + barX - half}px ${y + barY - BAR_HALF_HEIGHT}px`
    }
    const text = this.mode === 'bar' ? shown * clamp((this.half.at - 60) / 70, 0, 1) : 0
    Object.assign(this.bar.style, place, { opacity: String(text) })
    Object.assign(this.dots.style, place, {
      opacity: String(this.mode === 'thinking' && this.isOn ? shown : 0)
    })
  }
}
