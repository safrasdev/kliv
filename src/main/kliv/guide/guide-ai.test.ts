import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
const { guideArgs, writeMcpConfig } = await import('./guide-ai')
const mcp = { url: 'http://127.0.0.1:1/mcp', secret: 'top-secret-123', close: () => {} }

describe('who drives the guide', () => {
  it("Kliv's own AI: Sonnet, medium effort, nothing of the user's settings", () => {
    const args = guideArgs('/cfg.json', null)
    expect(args).toEqual(expect.arrayContaining(['--model', 'claude-sonnet-5-5', '--effort', 'medium', '--setting-sources', '']))
    expect(args).not.toContain('--resume')
  })
  it("a connected agent: a copy of its own session, the guide's rules added, the guide's tools allowed", () => {
    const args = guideArgs('/cfg.json', { sessionId: 'abc', cwd: '/w' })
    expect(args.slice(1, 6)).toEqual(['--resume', 'abc', '--fork-session', '--append-system-prompt', expect.any(String)])
    expect(args).not.toContain('--system-prompt')
    expect(args[args.indexOf('--allowedTools') + 1]).toMatch(/^mcp__kliv__/)
    expect(args).toContain('--no-session-persistence')
    expect(args).not.toContain('--max-budget-usd')
  })
})

describe("the guide's secret", () => {
  it('never goes on the command line, where every process could read it', () => {
    const args = guideArgs('/cfg.json', null)
    expect(args.join(' ')).not.toContain('top-secret-123')
    expect(args[args.indexOf('--mcp-config') + 1]).toBe('/cfg.json')
  })
  it('sits in a file only this user can read', async () => {
    const { statSync, readFileSync, rmSync } = await import('node:fs')
    const { dirname } = await import('node:path')
    const file = writeMcpConfig(mcp)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(statSync(dirname(file)).mode & 0o777).toBe(0o700)
    expect(readFileSync(file, 'utf8')).toContain('Bearer top-secret-123')
    rmSync(dirname(file), { recursive: true })
  })
})
