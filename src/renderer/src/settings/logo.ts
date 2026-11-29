// The Settings logo is Kliv's real cursor, drawn by the same shader (ask-blob.ts): it pours in when the window opens,
// its colours keep flowing, and it leans toward the mouse. It sleeps while the window is away.
import { createBlob } from '../kliv/ask-blob'

const SIZE = 92
const GROW = 1.55
const POUR_MS = 900
const FRAME_MS = 1000 / 30

export function startLogo(canvas: HTMLCanvasElement): void {
  const blob = createBlob(canvas, SIZE, SIZE)
  if (!blob) {
    return
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const born = performance.now()
  let last = 0
  let frame = 0
  const draw = (now: number): void => {
    frame = 0
    if (document.hidden) {
      return
    }
    if (now - last >= FRAME_MS) {
      last = now
      const t = still ? 1 : Math.min(1, (now - born) / POUR_MS)
      // An overshoot that settles, like the cursor opening on the screen.
      const pour = t < 1 ? 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-5 * t) : 1
      const grow = Math.max(0.01, GROW * pour)
      const k = grow * 1.25
      blob.draw({
        bar: [0, 0],
        half: [0, 0],
        grow,
        melt: 0,
        drop: 0,
        flow: still ? 2.4 : 2.4 + (now - born) / 1400,
        shift: [13 * k, 20.5 * k]
      })
    }
    if (!still) {
      frame = requestAnimationFrame(draw)
    }
  }
  const wake = (): void => {
    if (!frame) {
      frame = requestAnimationFrame(draw)
    }
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)
  // It leans toward the mouse, a few degrees.
  window.addEventListener('pointermove', (event) => {
    if (still) {
      return
    }
    const box = canvas.getBoundingClientRect()
    const dx = (event.clientX - (box.left + box.width / 2)) / innerWidth
    const dy = (event.clientY - (box.top + box.height / 2)) / innerHeight
    canvas.style.rotate = `${(dx * 14).toFixed(2)}deg`
    canvas.style.translate = `${(dx * 6).toFixed(1)}px ${(dy * 6).toFixed(1)}px`
  })
  wake()
}
