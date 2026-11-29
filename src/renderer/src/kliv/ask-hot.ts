// While the screen is his again, main lets him click only what is left of the layer: it has to know where that is.
import type { KlivApi } from '../../../shared/kliv'

const LOOK_MS = 150

export function tellHot(
  api: KlivApi,
  hasAll: () => boolean,
  find: () => DOMRect | null
): { tell: () => void; start: () => void; stop: () => void } {
  let timer = 0
  let told = ''
  const tell = (): void => {
    const rect = hasAll() ? null : find()
    const now = rect ? [rect.left, rect.top, rect.width, rect.height].map(Math.round) : null
    const key = String(now)
    if (key !== told) {
      told = key
      api.hot(now ? [now[0], now[1], now[2], now[3]] : null)
    }
  }
  const stop = (): void => window.clearInterval(timer)
  const start = (): void => {
    stop()
    timer = window.setInterval(tell, LOOK_MS)
    tell()
  }
  return { tell, start, stop }
}
