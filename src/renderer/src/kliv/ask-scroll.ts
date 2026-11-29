// Scrolling goes through the layer to the window under it, once a frame. What points at the screen goes away with it.
import type { KlivApi } from '../../../shared/kliv'

/** A touch of the trackpad is not a scroll. */
const MOVED = 48
const REST_MS = 600
const LINE = 16

export function passScrolls(
  api: KlivApi,
  on: { isOn: () => boolean; isOnCard: (x: number, y: number) => boolean; moved: () => void }
): void {
  let dx = 0
  let dy = 0
  let frame = 0
  let sum = 0
  let last = 0
  window.addEventListener('wheel', (event) => {
    const { clientX: x, clientY: y } = event
    if (!on.isOn() || event.ctrlKey || on.isOnCard(x, y)) {
      return
    }
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1
    dx += event.deltaX * unit
    dy += event.deltaY * unit
    sum = event.timeStamp - last > REST_MS ? 0 : sum
    last = event.timeStamp
    sum += Math.abs(event.deltaX) + Math.abs(event.deltaY)
    if (sum > MOVED) {
      on.moved()
    }
    frame ||= requestAnimationFrame(() => {
      frame = 0
      const [moveX, moveY] = [Math.round(dx), Math.round(dy)]
      dx -= moveX
      dy -= moveY
      if (moveX || moveY) {
        api.scroll(x, y, moveX, moveY)
      }
    })
  })
}
