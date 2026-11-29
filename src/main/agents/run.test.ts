import { describe, expect, it, vi } from 'vitest'

vi.mock('../claude', () => ({ claudeCommand: () => '/bin/claude', codexCommand: () => '/bin/codex', toolPath: () => '/bin' }))
const { agentArgs, readClaudeLine } = await import('./run')
const claude = { name: 'Max', kind: 'claude' as const, cwd: '/w', sessionId: 'abc' }

describe('asking a connected agent', () => {
  it('Claude Code: a copy of its session, nothing saved, Kliv\'s rules added', () => {
    const { file, args } = agentArgs(claude, '/t/s.jpg', '/t/a.txt')
    expect(file).toBe('/bin/claude')
    expect(args.slice(0, 5)).toEqual(['-p', '--resume', 'abc', '--fork-session', '--no-session-persistence'])
    expect(args[args.indexOf('--append-system-prompt') + 1]).toContain('[[x,y,w,h]]')
    // A resumed session's limit would count its whole history: a long-used agent would stop at once.
    expect(args).not.toContain('--max-budget-usd')
  })
  it('Codex: its session resumed without saving, with the screen attached and the answer to a file', () => {
    const { file, args } = agentArgs({ ...claude, kind: 'codex' }, '/t/s.jpg', '/t/a.txt')
    expect(file).toBe('/bin/codex')
    expect(args.slice(0, 4)).toEqual(['exec', 'resume', 'abc', '-'])
    expect(args).toEqual(expect.arrayContaining(['--ephemeral', '-i', '/t/s.jpg', '-o', '/t/a.txt']))
  })
  it('reads the answer, a failure and what it is doing from Claude Code', () => {
    expect(readClaudeLine('{"type":"result","result":" Here [[1,2,3,4]] "}')).toEqual({ result: 'Here [[1,2,3,4]]' })
    expect(readClaudeLine('{"type":"result","is_error":true,"result":"budget"}')).toEqual({ error: 'budget' })
    expect(readClaudeLine('{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read"}]}}')).toEqual({ step: 'Working (Read)…' })
    expect(readClaudeLine('not json')).toEqual({})
    expect(readClaudeLine('{"type":"result","is_error":true,"subtype":"error_max_budget_usd"}')).toEqual({ error: 'it reached its spending limit' })
    expect(readClaudeLine('{"type":"result","is_error":true,"subtype":"error_max_turns"}')).toEqual({ error: 'it took too many steps' })
    expect(readClaudeLine('{"type":"result","is_error":true,"subtype":"error_during_execution"}')).toEqual({ error: 'it hit an error while working' })
  })
})
