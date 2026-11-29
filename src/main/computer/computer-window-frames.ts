// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
// Where a window and each thing in it were at its latest snapshot. The macOS helper adds `klivCursor` to each
// snapshot: element frames in window points ([index, x, y, width, height]) and the screen rects of ordinary windows
// above the target window. Kliv keeps the latest per window and strips the field before any caller sees it.

type CursorHints = { frames?: unknown; above?: unknown }
type Rect = [number, number, number, number]

type WindowEntry = {
  pid: number
  windowId: number | null
  window: { x: number; y: number; width: number; height: number }
  hidden: boolean
  frames: Map<number, Rect>
}

const MAX_ENTRIES = 24
const entries = new Map<string, WindowEntry>()

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function rows(value: unknown, size: number): number[][] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.filter(
    (row): row is number[] => Array.isArray(row) && row.length === size && row.every(isNum)
  )
}

/** Remembers the window frames inside a computer-use result and removes the hints from it. */
export function takeComputerWindowFrames(result: unknown): void {
  const snapshot = (result as { snapshot?: Record<string, unknown> } | null)?.snapshot
  if (!snapshot || typeof snapshot !== 'object') {
    return
  }
  const hints = snapshot.klivCursor as CursorHints | undefined
  delete snapshot.klivCursor
  const app = snapshot.app as { pid?: unknown } | undefined
  const win = snapshot.window as Record<string, unknown> | undefined
  if (!hints || !app || !win || !isNum(app.pid) || !isNum(win.x) || !isNum(win.y)) {
    return
  }
  if (!isNum(win.width) || !isNum(win.height)) {
    return
  }
  const windowId = isNum(win.id) ? win.id : null
  const frames = new Map<number, Rect>()
  for (const [index, x, y, w, h] of rows(hints.frames, 5)) {
    frames.set(index, [x, y, w, h])
  }
  const entry: WindowEntry = {
    pid: app.pid,
    windowId,
    window: { x: win.x, y: win.y, width: win.width, height: win.height },
    hidden: win.isMinimized === true || win.isOffscreen === true,
    frames
  }
  const key = `${entry.pid}:${windowId ?? 'main'}`
  entries.delete(key)
  entries.set(key, entry)
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value
    if (oldest === undefined) {
      break
    }
    entries.delete(oldest)
  }
}

/** Where a window and its things were at its latest snapshot, in screen points; null when unseen or hidden. */
export function computerWindowFrames(
  pid: number,
  windowId: number | null
): {
  window: { x: number; y: number; width: number; height: number }
  frames: ReadonlyMap<number, [number, number, number, number]>
} | null {
  const entry = entries.get(`${pid}:${windowId ?? 'main'}`)
  return entry && !entry.hidden ? { window: entry.window, frames: entry.frames } : null
}

export function resetComputerWindowFramesForTest(): void {
  entries.clear()
}
