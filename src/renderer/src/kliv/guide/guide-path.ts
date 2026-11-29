// The lines the guide's cursor draws around and under things.
import type { GuideMark, ScreenRect } from '../../../../shared/kliv-guide'
import type { Point } from '../ask-pen'

const ROUND = 72

/** A loop around the thing: rounder for small things, more like the thing itself for wide ones. */
function loop(rect: ScreenRect, squareness: number, pad: number): Point[] {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const a = rect.width / 2 + pad
  const b = rect.height / 2 + pad
  const power = 2 / squareness
  const start = -2.2
  return Array.from({ length: ROUND + 3 }, (_, i) => {
    const angle = start + (i / ROUND) * Math.PI * 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return {
      x: cx + a * Math.sign(c) * Math.abs(c) ** power,
      y: cy + b * Math.sign(s) * Math.abs(s) ** power
    }
  })
}

export function markPath(mark: GuideMark, rect: ScreenRect): Point[] {
  if (mark === 'circle') {
    const isWide = rect.width > rect.height * 2.4
    return loop(rect, isWide ? 3.4 : 2.2, isWide ? 10 : 12)
  }
  if (mark === 'box') {
    return loop(rect, 7, 8)
  }
  if (mark === 'underline') {
    const y = rect.y + rect.height + 5
    return Array.from({ length: 24 }, (_, i) => {
      const t = i / 23
      return { x: rect.x + rect.width * t, y: y + Math.sin(t * Math.PI) * 2.5 }
    })
  }
  return []
}

/** Where the cursor rests: on the thing, or at the edge of what is drawn around it. */
export function restPoint(mark: GuideMark, rect: ScreenRect): Point {
  if (mark === 'point') {
    return {
      x: rect.x + Math.min(rect.width * 0.6, rect.width - 4),
      y: rect.y + Math.min(rect.height * 0.62, rect.height - 2)
    }
  }
  if (mark === 'underline') {
    return { x: rect.x + rect.width, y: rect.y + rect.height + 5 }
  }
  return { x: rect.x + rect.width * 0.86, y: rect.y + rect.height + 4 }
}
