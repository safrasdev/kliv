import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/' } }))

import { readShot, readSnap } from './kliv-screen'

describe('the picture', () => {
  it('is read whole or not at all', () => {
    const shot = Buffer.concat([Buffer.from('2 1\n'), Buffer.from([1, 2, 3, 255, 4, 5, 6, 255])])
    expect(readShot(shot)).toMatchObject({ width: 2, height: 1 })
    expect(readShot(shot.subarray(0, 9))).toBeNull()
    expect(readShot(Buffer.from('nothing'))).toBeNull()
  })
})

describe('the real places', () => {
  it('win over the AI, on a second display too', () => {
    const display = { x: 1000, y: 0, width: 2000, height: 1000 }
    expect(
      readSnap(
        [
          [10, 10, 50, 50],
          [1, 2, 3, 4]
        ],
        [[1200, 100, 400, 50], null],
        display
      )
    ).toEqual([
      [100, 100, 200, 50],
      [1, 2, 3, 4]
    ])
    expect(readSnap([[1, 2, 3, 4]], 'broken', display)).toEqual([[1, 2, 3, 4]])
  })
})

describe('the window in front', async () => {
  const { frontArgs } = await import('./kliv-screen')
  it("is looked for on Kliv's own display only, when it knows it", () => {
    expect(frontArgs(7, { x: 1000, y: -200, width: 2000.4, height: 1000 })).toEqual(['front', '7', '1000', '-200', '2000', '1000'])
    expect(frontArgs(7, null)).toEqual(['front', '7'])
  })
})
