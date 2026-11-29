import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, ipcMain: {}, shell: {}, systemPreferences: {} }))
const { agentRows } = await import('./settings')

describe('agent rows in Settings', () => {
  const at = Date.now()
  const session = (id: string, title: string | null, cwd = '/w/shop') =>
    ({ kind: 'claude' as const, sessionId: id, cwd, title, firstText: 'hi', changedAt: at })

  it('lists saved sessions by the name they were given, else by their folder', () => {
    const rows = agentRows([session('a', 'Max'), session('b', null, '/w/app')], [], [])
    expect(rows.map((r) => [r.name, r.connected, r.running])).toEqual([
      ['Max', false, false],
      ['app', false, false]
    ])
  })
  it('marks the ones running now, and adds a running agent that has no saved session listed', () => {
    const rows = agentRows(
      [session('a', 'Max')],
      [
        { kind: 'claude', pid: 1, cwd: '/w/shop', sessionId: 'a' },
        { kind: 'codex', pid: 2, cwd: '/w/web', sessionId: 'c' },
        { kind: 'claude', pid: 3, cwd: '/', sessionId: null }
      ],
      []
    )
    expect(rows.map((r) => [r.name, r.kind, r.running])).toEqual([
      ['Max', 'claude', true],
      ['web', 'codex', true]
    ])
  })
  it('keeps connected agents first, with the name the user gave them, even when not listed any more', () => {
    const rows = agentRows(
      [session('a', 'Max'), session('b', 'Bea')],
      [],
      [
        { name: 'K', kind: 'claude', cwd: '/w/shop', sessionId: 'a' },
        { name: 'Old', kind: 'claude', cwd: '/w/old', sessionId: 'z' }
      ]
    )
    expect(rows.map((r) => [r.name, r.connected])).toEqual([
      ['K', true],
      ['Old', true],
      ['Bea', false]
    ])
  })
})

describe("Kliv Cursor's own permission", async () => {
  const { readHelperAccess } = await import('./settings')
  it('reads the helper status line', () => {
    expect(readHelperAccess('{"accessibility":"granted","screenshots":"not-granted","sessionLocked":false}\n')).toBe(true)
    expect(readHelperAccess('{"accessibility":"not-granted","screenshots":"granted","sessionLocked":false}')).toBe(false)
  })
  it('does not know while the Mac is locked, or when the helper said nothing', () => {
    expect(readHelperAccess('{"accessibility":"not-granted","screenshots":"granted","sessionLocked":true}')).toBeNull()
    expect(readHelperAccess('')).toBeNull()
  })
})

describe('Claude Code signed in', async () => {
  const { readSignedIn } = await import('./settings')
  it('reads `claude auth status`', () => {
    expect(readSignedIn('{\n  "loggedIn": true,\n  "authMethod": "claude.ai"\n}')).toBe(true)
    expect(readSignedIn('{"loggedIn": false}')).toBe(false)
    expect(readSignedIn('not json')).toBe(false)
  })
})
