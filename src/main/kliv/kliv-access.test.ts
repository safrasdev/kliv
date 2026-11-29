import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/' } }))
const spawned: string[][] = []
let exitCode = 5
vi.mock('node:child_process', () => ({
  spawn: (_file: string, args: string[]) => {
    spawned.push(args)
    const child = Object.assign(new EventEmitter(), {
      stdin: Object.assign(new EventEmitter(), { write: () => true, end: () => {} }),
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => {}
    })
    setTimeout(() => {
      child.emit('exit', exitCode)
      child.emit('close', exitCode)
    }, 1)
    return child
  }
}))

const { passClick, passScroll, resetAccess, whenNoAccess } = await import('./kliv-screen')
const tick = () => new Promise((r) => setTimeout(r, 10))

describe('without Accessibility', () => {
  it('a passed click says so once, and scrolling stops starting helpers', async () => {
    const told = vi.fn()
    whenNoAccess(told)
    await passClick({ x: 1, y: 2 })
    expect(told).toHaveBeenCalledTimes(1)
    passScroll(1, { x: 1, y: 1 }, 0, 5)
    passScroll(1, { x: 1, y: 1 }, 0, 5)
    await tick()
    expect(spawned.filter((args) => args[0] === 'scroll')).toHaveLength(0)
    expect(told).toHaveBeenCalledTimes(1)
  })
  it('a scroll helper that exits for lack of it is not started again, until Kliv opens again', async () => {
    resetAccess()
    const told = vi.fn()
    whenNoAccess(told)
    passScroll(1, { x: 1, y: 1 }, 0, 5)
    await tick()
    passScroll(1, { x: 1, y: 1 }, 0, 5)
    await tick()
    expect(spawned.filter((args) => args[0] === 'scroll')).toHaveLength(1)
    expect(told).toHaveBeenCalledTimes(1)
    resetAccess()
    exitCode = 0
    passScroll(1, { x: 1, y: 1 }, 0, 5)
    expect(spawned.filter((args) => args[0] === 'scroll')).toHaveLength(2)
  })
})
