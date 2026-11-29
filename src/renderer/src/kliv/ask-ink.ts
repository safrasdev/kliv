// What he draws: finished lines on one canvas, the line being drawn on another, so only that one is redrawn.
import { closesItself, drawStroke, type Point, type Rect, type Stroke } from './ask-pen'

const FADE_MS = 260

export class AskInk {
  strokes: Stroke[] = []
  private live: Stroke | null = null
  private dirty: Rect | null = null
  private fade = 0
  /** Two pictures the size of the screen: only there while something is drawn. */
  private hasCanvas = false
  private readonly inkCanvas = document.querySelector<HTMLCanvasElement>('#ink')!
  private readonly liveCanvas = document.querySelector<HTMLCanvasElement>('#live')!

  get isDrawing(): boolean {
    return this.live !== null
  }

  get hasStrokes(): boolean {
    return this.strokes.length > 0
  }

  resize(): void {
    if (!this.hasCanvas) {
      return
    }
    const scale = window.devicePixelRatio || 1
    for (const canvas of [this.inkCanvas, this.liveCanvas]) {
      canvas.width = Math.round(innerWidth * scale)
      canvas.height = Math.round(innerHeight * scale)
      canvas.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0)
    }
    this.bake()
  }

  private ready(): void {
    if (!this.hasCanvas) {
      this.hasCanvas = true
      this.resize()
    }
  }

  private release(): void {
    if (this.live || this.hasStrokes) {
      return
    }
    this.hasCanvas = false
    this.dirty = null
    for (const canvas of [this.inkCanvas, this.liveCanvas]) {
      canvas.width = 0
      canvas.height = 0
    }
  }

  clear(): void {
    this.live = null
    if (!this.hasStrokes) {
      this.release()
      return
    }
    this.strokes = []
    this.inkCanvas.style.opacity = '0'
    window.clearTimeout(this.fade)
    this.fade = window.setTimeout(() => {
      this.bake()
      this.release()
    }, FADE_MS)
  }

  scrolledAway(): void {
    this.clear()
  }

  begin(x: number, y: number): void {
    this.ready()
    this.live = { points: [{ x, y }], isClosed: false, flow: 0 }
  }

  add(x: number, y: number): void {
    const last = this.live?.points.at(-1)
    if (!this.live || !last) {
      return
    }
    // Follows a hair behind the hand, so it does not shake.
    const point = { x: last.x + (x - last.x) * 0.62, y: last.y + (y - last.y) * 0.62 }
    if (Math.hypot(point.x - last.x, point.y - last.y) > 1.2) {
      this.live.points.push(point)
    }
  }

  /** The guide's hand does not shake. */
  addExact(x: number, y: number): void {
    const last = this.live?.points.at(-1)
    if (this.live && last && Math.hypot(x - last.x, y - last.y) > 1) {
      this.live.points.push({ x, y })
    }
  }

  /** The whole line at once, as it was meant. */
  endPath(points: readonly Point[], isClosed: boolean): void {
    this.live = null
    this.ready()
    this.strokes.push({ points: [...points], flow: 0, isClosed })
    this.bake()
  }

  end(flow: number): void {
    const stroke = this.live
    this.live = null
    if (!stroke || stroke.points.length < 4) {
      this.release()
      return
    }
    this.strokes.push({ ...stroke, flow: flow * 0.9, isClosed: closesItself(stroke.points) })
    this.bake()
  }

  /** Returns true while a line is being drawn. */
  drawLive(flow: number): boolean {
    const context = this.liveCanvas.getContext('2d')
    if (context && this.dirty) {
      context.clearRect(this.dirty.x, this.dirty.y, this.dirty.width, this.dirty.height)
      this.dirty = null
    }
    if (!this.live || !context) {
      return false
    }
    this.dirty = drawStroke(context, { ...this.live, flow: flow * 0.9 })
    return true
  }

  private bake(): void {
    window.clearTimeout(this.fade)
    const context = this.inkCanvas.getContext('2d')
    context?.clearRect(0, 0, innerWidth, innerHeight)
    this.inkCanvas.style.opacity = '1'
    for (const stroke of this.strokes) {
      if (context) {
        drawStroke(context, stroke)
      }
    }
  }
}
