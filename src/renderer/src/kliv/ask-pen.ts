// The pen: one even line with round ends and corners, filled with the arrow's colours and edged in white.
// A circle closes itself.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; width: number; height: number }
export type Stroke = { points: Point[]; isClosed: boolean; flow: number }

type LinePoint = Point & { along: number }

const COLORS = [
  [255, 107, 94],
  [255, 154, 77],
  [255, 209, 102],
  [255, 143, 163]
]
const WIDTH = 8.5
const EDGE = 5.5
const STEP = 3
const SMOOTH = 14

const mix = (a: number, b: number, t: number): number => a + (b - a) * t

function colorAt(place: number): string {
  const count = COLORS.length
  const at = ((place % count) + count) % count
  const from = Math.floor(at)
  const t = at - from
  const soft = t * t * (3 - 2 * t)
  const [a, b] = [COLORS[from], COLORS[(from + 1) % count]]
  return `rgb(${a.map((value, i) => Math.round(mix(value, b[i], soft))).join(' ')})`
}

export function strokeLength(points: readonly Point[]): number {
  let length = 0
  for (let i = 1; i < points.length; i += 1) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
  }
  return length
}

/** Does it come back to where it began? */
export function closesItself(points: readonly Point[]): boolean {
  const length = strokeLength(points)
  const [first, last] = [points[0], points.at(-1)]
  if (!first || !last || length < 140) {
    return false
  }
  return Math.hypot(first.x - last.x, first.y - last.y) < Math.max(38, length * 0.14)
}

export function strokeRect(points: readonly Point[]): Rect {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/** The end of a circle is led to its beginning. */
function meet(points: readonly Point[]): Point[] {
  const moved = points.map((point) => ({ ...point }))
  const [first, last] = [points[0], points.at(-1) ?? points[0]]
  const from = Math.floor(points.length * 0.6)
  for (let i = from; i < moved.length; i += 1) {
    const t = (i - from) / Math.max(1, moved.length - 1 - from)
    const soft = t * t * (3 - 2 * t)
    moved[i].x += (first.x - last.x) * soft
    moved[i].y += (first.y - last.y) * soft
  }
  moved.pop()
  return moved
}

/** Even steps, then a soft average, so every corner becomes round. */
export function smoothLine({ points, isClosed }: Stroke): LinePoint[] {
  if (points.length < 3) {
    return []
  }
  const source = isClosed ? meet(points) : [...points]
  if (isClosed) {
    source.push(source[0])
  }
  let line: Point[] = []
  let rest = 0
  for (let i = 1; i < source.length; i += 1) {
    const [a, b] = [source[i - 1], source[i]]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let done = rest
    for (; done < length; done += STEP) {
      line.push({ x: mix(a.x, b.x, done / length), y: mix(a.y, b.y, done / length) })
    }
    rest = done - length
  }
  if (!isClosed) {
    line.push(source.at(-1) ?? source[0])
  }
  const count = line.length
  if (count < 3) {
    return []
  }
  for (let pass = 0; pass < SMOOTH; pass += 1) {
    line = line.map((point, i) => {
      if (!isClosed && (i === 0 || i === count - 1)) {
        return point
      }
      const [a, b] = [line[(i - 1 + count) % count], line[(i + 1) % count]]
      return { x: (a.x + 2 * point.x + b.x) / 4, y: (a.y + 2 * point.y + b.y) / 4 }
    })
  }
  if (isClosed) {
    line.push(line[0], line[1])
  }
  let along = 0
  return line.map((point, i) => {
    const before = line[i - 1]
    along += before ? Math.hypot(point.x - before.x, point.y - before.y) : 0
    return { ...point, along }
  })
}

function trace(context: CanvasRenderingContext2D, line: readonly Point[], dx = 0, dy = 0): void {
  context.beginPath()
  line.forEach((point, i) =>
    i ? context.lineTo(point.x + dx, point.y + dy) : context.moveTo(point.x + dx, point.y + dy)
  )
}

/** Draws one stroke and says which part of the canvas it used. */
export function drawStroke(context: CanvasRenderingContext2D, stroke: Stroke): Rect | null {
  const line = smoothLine(stroke)
  if (line.length < 2) {
    return null
  }
  const length = line.at(-1)?.along ?? 0
  // A circle's colours meet where it closes.
  const turns = stroke.isClosed
    ? (Math.max(1, Math.round(length / 380)) * COLORS.length) / length
    : 1 / 95
  context.save()
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.save()
  context.shadowColor = '#0007'
  context.shadowBlur = 13 * (window.devicePixelRatio || 1)
  context.shadowOffsetY = 6 * (window.devicePixelRatio || 1)
  context.strokeStyle = '#fff'
  context.lineWidth = WIDTH + EDGE
  trace(context, line)
  context.stroke()
  context.restore()
  context.lineWidth = WIDTH
  for (let i = 1; i < line.length; i += 1) {
    context.strokeStyle = colorAt(line[i].along * turns - stroke.flow)
    context.beginPath()
    context.moveTo(line[i - 1].x, line[i - 1].y)
    context.lineTo(line[i].x, line[i].y)
    context.stroke()
  }
  context.globalAlpha = 0.5
  context.strokeStyle = '#fff'
  context.lineWidth = 1.8
  trace(context, line, -1.3, -1.9)
  context.stroke()
  context.restore()
  const rect = strokeRect(line)
  return { x: rect.x - 40, y: rect.y - 40, width: rect.width + 80, height: rect.height + 90 }
}
