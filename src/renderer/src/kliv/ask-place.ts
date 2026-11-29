// Where the answer goes: next to the cursor, never over the things it points at.
import type { Point, Rect } from './ask-pen'

type Size = { width: number; height: number }

const GAP = 50
const TOP = 34

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(low, high), Math.max(low, value))

function covered(place: Rect, rects: readonly Rect[]): number {
  let area = 0
  for (const rect of rects) {
    const w =
      Math.min(place.x + place.width + GAP, rect.x + rect.width) - Math.max(place.x - GAP, rect.x)
    const h =
      Math.min(place.y + place.height + 14, rect.y + rect.height) - Math.max(place.y - 14, rect.y)
    area += Math.max(0, w) * Math.max(0, h)
  }
  return area
}

/** The free place closest to the cursor. */
export function placeCard(card: Size, cursor: Point, screen: Size, free: readonly Rect[]): Point {
  const { width, height } = card
  const right = screen.width - width - 24
  const bottom = screen.height - height - 24
  const tries: [number, number][] = [
    [cursor.x + 46, cursor.y + 34],
    [cursor.x - width - 20, cursor.y + 26],
    [cursor.x + 46, cursor.y - height - 20],
    [cursor.x - width - 20, cursor.y - height - 20],
    // beside, above and under everything it points at
    ...free.flatMap((rect): [number, number][] => [
      [rect.x + rect.width + GAP + 10, rect.y - 20],
      [rect.x - width - GAP - 10, rect.y - 20],
      [rect.x, rect.y + rect.height + 40],
      [rect.x, rect.y - height - 40]
    ]),
    [right, bottom],
    [right, TOP],
    [24, bottom],
    [24, TOP]
  ]
  let best = { x: 24, y: TOP, cost: Number.POSITIVE_INFINITY }
  for (const [wantX, wantY] of tries) {
    const x = clamp(wantX, 16, screen.width - width - 16)
    const y = clamp(wantY, TOP, screen.height - height - 16)
    const cost =
      covered({ x, y, width, height }, free) * 20 + Math.hypot(x - cursor.x, y - cursor.y)
    if (cost < best.cost) {
      best = { x, y, cost }
    }
  }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}

/** The middle of the popup joined to the guide's cursor: beside it, on the screen, off the thing it shows. */
export function placePopup(size: Size, cursor: Point, free: Rect | null): Point {
  const { width, height } = size
  const tries: [number, number][] = [
    [cursor.x + 34, cursor.y + 30],
    [cursor.x - width - 12, cursor.y + 34],
    [cursor.x + 30, cursor.y - height - 12],
    [cursor.x - width - 12, cursor.y - height - 12],
    [cursor.x - width / 2, cursor.y + 52],
    [cursor.x - width / 2, cursor.y - height - 22]
  ]
  let best = { x: 0, y: 0, cost: Number.POSITIVE_INFINITY }
  tries.forEach(([wantX, wantY], i) => {
    const x = clamp(wantX, 10, window.innerWidth - width - 10)
    const y = clamp(wantY, TOP, window.innerHeight - height - 10)
    const moved = Math.hypot(x - wantX, y - wantY)
    const over = free ? covered({ x: x + GAP, y, width: width - 2 * GAP, height }, [free]) : 0
    const isOnCursor =
      cursor.x > x - 6 && cursor.x < x + width + 6 && cursor.y > y - 6 && cursor.y < y + height + 6
    const cost = moved * 3 + over * 0.6 + i * 4 + (isOnCursor ? 900 : 0)
    if (cost < best.cost) {
      best = { x, y, cost }
    }
  })
  return { x: best.x + width / 2, y: best.y + height / 2 }
}
