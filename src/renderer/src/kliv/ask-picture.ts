// What the AI gets to see, and colours read from the real pixels.
import type { AskPicture } from '../../../shared/kliv'
import { drawStroke, smoothLine, strokeRect, type Point, type Stroke } from './ask-pen'

/** The long edge of the picture that is sent; more is made smaller again on the way. */
const LONG_EDGE = 1568

function toImage(picture: AskPicture): ImageData {
  const bytes = new Uint8ClampedArray(picture.pixels.length)
  bytes.set(picture.pixels)
  return new ImageData(bytes, picture.width, picture.height)
}

/** The screen with the drawing on it, as a small JPEG. */
export async function pictureToSend(
  picture: AskPicture,
  strokes: readonly Stroke[],
  screen: { width: number; height: number }
): Promise<Uint8Array> {
  const scale = Math.min(1, LONG_EDGE / Math.max(picture.width, picture.height))
  const canvas = new OffscreenCanvas(
    Math.round(picture.width * scale),
    Math.round(picture.height * scale)
  )
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('No picture of the screen')
  }
  context.imageSmoothingQuality = 'high'
  const bitmap = await createImageBitmap(toImage(picture))
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  context.scale(canvas.width / screen.width, canvas.height / screen.height)
  for (const stroke of strokes) {
    drawStroke(context as unknown as CanvasRenderingContext2D, stroke)
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 })
  return new Uint8Array(await blob.arrayBuffer())
}

function isInside(line: readonly Point[], x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i, i += 1) {
    const [a, b] = [line[i], line[j]]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

/** "#RRGGBB" of the colour that fills most of these pixels. */
function mostOf(picture: AskPicture, places: Iterable<[number, number]>): string {
  const counts = new Map<number, number>()
  let best = 0
  let bestCount = 0
  for (const [x, y] of places) {
    if (x < 0 || y < 0 || x >= picture.width || y >= picture.height) {
      continue
    }
    const at = (y * picture.width + x) * 4
    const color =
      (picture.pixels[at] << 16) | (picture.pixels[at + 1] << 8) | picture.pixels[at + 2]
    const count = (counts.get(color) ?? 0) + 1
    counts.set(color, count)
    if (count > bestCount) {
      best = color
      bestCount = count
    }
  }
  return `#${best.toString(16).padStart(6, '0').toUpperCase()}`
}

/** The exact pixel there. */
export function colorAtPoint(picture: AskPicture, x: number, y: number): string {
  return mostOf(picture, [[Math.floor(x * picture.width), Math.floor(y * picture.height)]])
}

/** The colour that fills most of what is circled. */
export function colorOfStroke(
  picture: AskPicture,
  stroke: Stroke,
  screen: { width: number; height: number }
): string {
  const line = smoothLine(stroke)
  const [sx, sy] = [picture.width / screen.width, picture.height / screen.height]
  const rect = strokeRect(line)
  const step = Math.max(1, Math.floor(Math.max(rect.width * sx, rect.height * sy) / 220))
  const places: [number, number][] = []
  for (let y = Math.floor(rect.y * sy); y < (rect.y + rect.height) * sy; y += step) {
    for (let x = Math.floor(rect.x * sx); x < (rect.x + rect.width) * sx; x += step) {
      if (isInside(line, x / sx, y / sy)) {
        places.push([x, y])
      }
    }
  }
  return mostOf(picture, places)
}

/** Where the cursor is and what is drawn, in thousandths of the picture. */
export function describeDrawing(
  strokes: readonly Stroke[],
  cursor: Point,
  screen: { width: number; height: number }
): string {
  const at = (x: number, y: number): string =>
    `${Math.round((x / screen.width) * 1000)},${Math.round((y / screen.height) * 1000)}`
  const drawn = strokes.map((stroke) => {
    if (stroke.isClosed) {
      const rect = strokeRect(stroke.points)
      return `a circle around [${at(rect.x, rect.y)},${at(rect.width, rect.height)}]`
    }
    const [first, last] = [stroke.points[0], stroke.points.at(-1) ?? stroke.points[0]]
    return `a line from [${at(first.x, first.y)}] to [${at(last.x, last.y)}]`
  })
  return `The cursor is at [${at(cursor.x, cursor.y)}]. Drawn: ${drawn.join('; ') || 'nothing'}.`
}
