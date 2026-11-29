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
