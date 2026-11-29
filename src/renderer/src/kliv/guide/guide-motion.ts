// The guide's cursor with its popup joined to it, as one liquid shape. It travels, draws, and stands still at rest.
import { createBlob, type Blob } from '../ask-blob'
import type { Point } from '../ask-pen'
import { clamp, placePopup } from '../ask-place'
import type { ScreenRect } from '../../../../shared/kliv-guide'

export const GUIDE_WIDTH = 1100
export const GUIDE_HEIGHT = 900
const STEP = 0.008

type Spring = { at: number; speed: number }
type Travel = {
  from: Point
  to: Point
  path: readonly Point[]
  took: number
  lasts: number
  done: () => void
}

function pull(spring: Spring, to: number, stiff: number, damp: number): void {
  spring.speed += ((to - spring.at) * stiff - spring.speed * damp) * STEP
  spring.at += spring.speed * STEP
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

function along(path: readonly Point[], t: number): Point {
  const at = clamp(t, 0, 1) * (path.length - 1)
  const i = Math.min(path.length - 2, Math.floor(at))
  const [a, b] = [path[i], path[i + 1]]
  return { x: a.x + (b.x - a.x) * (at - i), y: a.y + (b.y - a.y) * (at - i) }
}

export class GuideMotion {
  isOn = false
  isOpen = false
  isBusy = false
  cursor: Point = { x: 0, y: 0 }
  size = { width: 220, height: 60 }
  /** What the popup must not cover. */
  keepFree: ScreenRect | null = null
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#guide')!
  private readonly popup = document.querySelector<HTMLElement>('#say')!
  private blob: Blob | null = null
  private readonly grow: Spring = { at: 0, speed: 0 }
  private readonly open: Spring = { at: 0, speed: 0 }
  private readonly half: [Spring, Spring] = [
    { at: 60, speed: 0 },
    { at: 24, speed: 0 }
  ]
  private readonly body: [Spring, Spring] = [
    { at: 0, speed: 0 },
    { at: 0, speed: 0 }
  ]
  private readonly dip: Spring = { at: 0, speed: 0 }
  private travel: Travel | null = null
  private flow = 0
  private awake = 0
  private before = 0
  private frame = 0

  constructor(private readonly onFrame: (cursor: Point, flow: number) => boolean) {}

  resize(): void {
    this.blob?.resize()
    this.wake()
  }

  put(at: Point): void {
    this.blob ??= createBlob(this.canvas, GUIDE_WIDTH, GUIDE_HEIGHT)
    this.cursor = at
    this.body[0] = { at: at.x, speed: 0 }
    this.body[1] = { at: at.y, speed: 0 }
    Object.assign(this.grow, { at: 0, speed: 9 })
    Object.assign(this.open, { at: 0, speed: 0 })
    this.wake(1.5)
  }

  /** A press: the cursor dips. */
  press(): void {
    this.dip.speed = -9
    this.wake()
  }

  go(to: Point): Promise<void> {
    const far = Math.hypot(to.x - this.cursor.x, to.y - this.cursor.y)
    return this.move([], to, far < 2 ? 0 : clamp(far / 1700, 0.24, 0.62))
  }

  /** The cursor runs along a line, drawing it. */
  follow(path: readonly Point[], seconds: number): Promise<void> {
    return this.move(path, path.at(-1) ?? this.cursor, seconds)
  }

  private move(path: readonly Point[], to: Point, lasts: number): Promise<void> {
    this.travel?.done()
    return new Promise((resolve) => {
      if (lasts === 0) {
        resolve()
        return
      }
      const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const seconds = isStill ? 0.01 : lasts
      this.travel = { from: this.cursor, to, path, took: 0, lasts: seconds, done: resolve }
      this.wake()
    })
  }

  wake(seconds = 1): void {
    this.awake = Math.max(this.awake, seconds)
    if (!this.frame) {
      this.before = performance.now()
      this.frame = requestAnimationFrame(this.tick)
    }
  }

  private step(travel: Travel, seconds: number): void {
    travel.took += seconds
    const t = clamp(travel.took / travel.lasts, 0, 1)
    if (travel.path.length > 1) {
      this.cursor = along(travel.path, t * t * (3 - 2 * t))
    } else {
      const e = ease(t)
      const { from, to } = travel
      // A small bow, like a hand.
      const bow = Math.sin(Math.PI * e) * Math.min(38, Math.abs(to.x - from.x) * 0.08)
      this.cursor = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e - bow }
    }
    if (t >= 1) {
      this.travel = null
      travel.done()
    }
  }

  private readonly tick = (now: number): void => {
    this.frame = 0
    const seconds = clamp((now - this.before) / 1000, 0.001, 0.034)
    this.before = now
    this.awake -= seconds
    if (this.travel) {
      this.step(this.travel, seconds)
    }
    const isOpen = this.isOn && this.isOpen
    const place = placePopup(this.size, this.cursor, this.keepFree)
    for (let time = 0; time < seconds; time += STEP) {
      pull(this.grow, this.isOn ? 1 : 0, 190, this.isOn ? 13 : 24)
      pull(this.open, isOpen ? 1 : 0, 230, isOpen ? 19 : 26)
      pull(this.half[0], this.size.width / 2, 240, 25)
      pull(this.half[1], this.size.height / 2, 240, 25)
      pull(this.body[0], place.x, 250, 25)
      pull(this.body[1], place.y, 250, 25)
      pull(this.dip, 0, 420, 20)
    }
    this.flow += seconds * (this.isBusy ? 3.4 : clamp(this.awake, 0, 1) * 1.2)
    this.draw()
    const isDrawing = this.onFrame(this.cursor, this.flow)
    const springs = [this.grow, this.open, ...this.half, ...this.body, this.dip]
    const isMoving = springs.some((spring, i) => Math.abs(spring.speed) > (i < 2 ? 0.02 : 1.5))
    if (this.travel || this.awake > 0 || isDrawing || isMoving || (this.isBusy && this.isOn)) {
      this.frame = requestAnimationFrame(this.tick)
    }
  }

  private draw(): void {
    const open = clamp(this.open.at, 0, 1.15)
    const { x, y } = this.cursor
    const isBody = open > 0.015
    const halfX = Math.max(0.01, 4 + (this.half[0].at - 4) * open)
    const halfY = Math.max(0.01, 4 + (this.half[1].at - 4) * open)
    // It grows out of the cursor.
    const bodyX = (this.body[0].at - x) * open
    const bodyY = (this.body[1].at - y) * open
    const pour = Math.sin(Math.PI * clamp(open, 0, 1))
    // Between the cursor and the popup, so both always fit.
    const shiftX = clamp(bodyX / 2, 70 - GUIDE_WIDTH / 2, GUIDE_WIDTH / 2 - 70)
    const shiftY = clamp(bodyY / 2, 70 - GUIDE_HEIGHT / 2, GUIDE_HEIGHT / 2 - 70)
    this.canvas.style.translate = `${x + shiftX - GUIDE_WIDTH / 2}px ${y + shiftY - GUIDE_HEIGHT / 2}px`
    this.blob?.draw({
      bar: [bodyX, bodyY],
      half: isBody ? [halfX, halfY] : [0.01, 0.01],
      grow: Math.max(0, this.grow.at) * (1 + this.dip.at * 0.5),
      melt: isBody ? 30 + pour * 10 : 0.5,
      drop: isBody ? pour * 9 : 0,
      flow: this.flow,
      shift: [shiftX, shiftY]
    })
    const { width, height } = this.size
    this.popup.style.translate = `${x + bodyX - width / 2}px ${y + bodyY - height / 2}px`
    this.popup.style.opacity = String(clamp((open - 0.7) * 4, 0, 1))
  }
}
