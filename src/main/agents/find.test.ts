import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { claudeProjectDir, newestFile, readPs, sessionFromArgs } from './find'

describe('reading running agents', () => {
  it('finds interactive Claude Code and Codex, not headless runs or other programs', () => {
    const ps = [
      '  101 claude',
      '  102 /Users/a/.local/bin/claude --resume=11111111-2222-3333-4444-555555555555 --output-format stream-json',
      '  103 claude -p --model x',
      '  104 /usr/local/bin/codex',
      '  105 codex exec resume abc hello',
      '  106 /bin/zsh -c claude',
      '  107 node /x/claude-helper.js'
    ].join('\n')
    expect(readPs(ps)).toEqual([
      { pid: 101, kind: 'claude', args: [] },
      {
        pid: 102,
        kind: 'claude',
        args: ['--resume=11111111-2222-3333-4444-555555555555', '--output-format', 'stream-json']
      },
      { pid: 104, kind: 'codex', args: [] }
    ])
  })

  it('takes the session id from the command when it is there', () => {
    expect(sessionFromArgs(['--resume=11111111-2222-3333-4444-555555555555'])).toBe(
      '11111111-2222-3333-4444-555555555555'
    )
    expect(sessionFromArgs(['--resume', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'])).toBe(
      'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    )
    expect(sessionFromArgs(['resume', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'])).toBe(
      'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    )
    expect(sessionFromArgs(['--model', 'x'])).toBeNull()
  })

  it("names Claude Code's project folder the way Claude Code does", () => {
    expect(claudeProjectDir('/h', '/Users/a/My Work/app.v2')).toBe(
      join('/h', '.claude', 'projects', '-Users-a-My-Work-app-v2')
    )
  })

  it('picks the newest session file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kliv-agents-'))
    mkdirSync(join(dir, 'sub'))
    writeFileSync(join(dir, 'old.jsonl'), '')
    writeFileSync(join(dir, 'sub', 'new.jsonl'), '')
    writeFileSync(join(dir, 'notes.txt'), '')
    utimesSync(join(dir, 'old.jsonl'), 1, 1)
    expect(newestFile(dir, '.jsonl')).toBe(join(dir, 'sub', 'new.jsonl'))
    expect(newestFile(join(dir, 'missing'), '.jsonl')).toBeNull()
  })
})

describe('saved sessions, by their names', async () => {
  const { listSessions, readSessionHead, readSessionTail } = await import('./find')
  const line = (o: object) => `${JSON.stringify(o)}\n`

  it('reads where a session runs, how it was started and what was asked first', () => {
    const head = line({ type: 'user', entrypoint: 'cli', cwd: '/w/shop', message: { content: 'fix the cart' } })
    expect(readSessionHead(head)).toEqual({ entry: 'cli', cwd: '/w/shop', firstText: 'fix the cart' })
  })

  it('takes the newest name it was given', () => {
    const tail = `"}\n${line({ type: 'custom-title', customTitle: 'Old' })}${line({ type: 'assistant' })}${line({ type: 'custom-title', customTitle: 'Max' })}`
    expect(readSessionTail(tail)).toBe('Max')
    expect(readSessionTail(line({ type: 'assistant' }))).toBeNull()
  })

  it('lists recent named Claude Code sessions newest first (and unnamed ones only while running), without headless runs', () => {
    const home = mkdtempSync(join(tmpdir(), 'kliv-home-'))
    const dir = join(home, '.claude', 'projects', '-w-shop')
    mkdirSync(dir, { recursive: true })
    const id = (n: number) => `0000000${n}-aaaa-bbbb-cccc-dddddddddddd`
    const write = (n: number, entry: string, title: string | null, age: number) => {
      const file = join(dir, `${id(n)}.jsonl`)
      writeFileSync(file, line({ type: 'user', entrypoint: entry, cwd: '/w/shop', message: { content: `ask ${n}` } }) + (title ? line({ type: 'custom-title', customTitle: title }) : ''))
      const t = Date.now() / 1000 - age
      utimesSync(file, t, t)
    }
    write(1, 'cli', 'Max', 100)
    write(2, 'sdk-cli', null, 50)
    write(3, 'claude-vscode', null, 10)
    write(4, 'cli', 'Too old', 30 * 86400)
    const list = listSessions(home)
    // Unnamed sessions are left out unless running now: they are mostly runs that programs start.
    expect(list.map((s) => [s.sessionId, s.title, s.firstText])).toEqual([[id(1), 'Max', 'ask 1']])
    expect(list[0]).toMatchObject({ kind: 'claude', cwd: '/w/shop' })
    expect(listSessions(home, Date.now(), new Set([id(3)])).map((s) => s.sessionId)).toEqual([id(3), id(1)])
  })
})
