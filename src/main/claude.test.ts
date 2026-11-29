import { describe, expect, it } from 'vitest'
import { findClaude } from './claude'

describe('findClaude', () => {
  it('takes the first claude on PATH', () => {
    const have = new Set(['/b/claude'])
    expect(findClaude({ PATH: '/a:/b', HOME: '/h' }, (p) => have.has(p))).toBe('/b/claude')
  })
  it('falls back to the usual install places', () => {
    const have = new Set(['/h/.local/bin/claude'])
    expect(findClaude({ PATH: '/usr/bin', HOME: '/h' }, (p) => have.has(p))).toBe('/h/.local/bin/claude')
  })
  it('is null when Claude Code is not installed', () => {
    expect(findClaude({ PATH: '/usr/bin', HOME: '/h' }, () => false)).toBeNull()
  })
})

describe('opened from Finder', async () => {
  const { findCodex, toolPath } = await import('./claude')
  it('adds the usual install places to the short PATH a Finder launch gets', () => {
    expect(toolPath({ PATH: '/usr/bin:/bin', HOME: '/h' }).split(':')).toEqual([
      '/h/.local/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin'
    ])
  })
  it('keeps PATH as it is when they are already in it', () => {
    expect(toolPath({ PATH: '/opt/homebrew/bin:/usr/bin', HOME: '/h' })).toBe('/h/.local/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin')
  })
  it('finds Codex like Claude Code', () => {
    const have = new Set(['/opt/homebrew/bin/codex'])
    expect(findCodex({ PATH: '/usr/bin', HOME: '/h' }, (p) => have.has(p))).toBe('/opt/homebrew/bin/codex')
    expect(findCodex({ PATH: '/usr/bin', HOME: '/h' }, () => false)).toBeNull()
  })
})
