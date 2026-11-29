// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  computerWindowFrames,
  resetComputerWindowFramesForTest,
  takeComputerWindowFrames
} from './computer-window-frames'

function result(extra: Record<string, unknown> = {}): { snapshot: Record<string, unknown> } {
  return {
    snapshot: {
      app: { name: 'Notes', bundleId: 'com.apple.Notes', pid: 42 },
      window: { id: 7, x: 100, y: 200, width: 800, height: 600, isMinimized: false },
      focusedElementId: 3,
      klivCursor: {
        frames: [
          [2, 10, 20, 100, 40],
          [3, 300, 400, 200, 20],
          [4, 'bad', 0, 0, 0]
        ],
        above: []
      },
      ...extra
    }
  }
}

describe('computer window frames', () => {
  beforeEach(() => resetComputerWindowFramesForTest())

  it('strips the hints so no caller ever sees them', () => {
    const r = result()
    takeComputerWindowFrames(r)
    expect(r.snapshot.klivCursor).toBeUndefined()
  })

  it('keeps the window and each element frame in window points', () => {
    takeComputerWindowFrames(result())
    const frames = computerWindowFrames(42, 7)
    expect(frames?.window).toEqual({ x: 100, y: 200, width: 800, height: 600 })
    expect(frames?.frames.get(2)).toEqual([10, 20, 100, 40])
    expect(frames?.frames.get(3)).toEqual([300, 400, 200, 20])
    expect(frames?.frames.has(4)).toBe(false)
  })

  it('keeps only the latest snapshot of each window', () => {
    takeComputerWindowFrames(result())
    takeComputerWindowFrames(result({ klivCursor: { frames: [[2, 1, 2, 3, 4]], above: [] } }))
    expect(computerWindowFrames(42, 7)?.frames.get(2)).toEqual([1, 2, 3, 4])
    expect(computerWindowFrames(42, 7)?.frames.has(3)).toBe(false)
  })

  it('knows nothing about other windows or windows without hints', () => {
    takeComputerWindowFrames(result())
    expect(computerWindowFrames(42, 8)).toBeNull()
    expect(computerWindowFrames(43, 7)).toBeNull()
    takeComputerWindowFrames(result({ window: { id: 9, x: 0, y: 0, width: 5, height: 5 }, klivCursor: undefined }))
    expect(computerWindowFrames(42, 9)).toBeNull()
  })

  it('treats a window with no id as the main window', () => {
    takeComputerWindowFrames(result({ window: { x: 0, y: 0, width: 10, height: 10 } }))
    expect(computerWindowFrames(42, null)?.window).toEqual({ x: 0, y: 0, width: 10, height: 10 })
  })

  it('skips minimized windows', () => {
    takeComputerWindowFrames(
      result({ window: { id: 7, x: 0, y: 0, width: 10, height: 10, isMinimized: true } })
    )
    expect(computerWindowFrames(42, 7)).toBeNull()
  })
})
