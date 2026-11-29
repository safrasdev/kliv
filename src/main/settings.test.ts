import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, ipcMain: {}, shell: {}, systemPreferences: {} }))
const { agentRows } = await import('./settings')

describe('agent rows in Settings', () => {
  it('shows running agents named by their folder, switched off', () => {
    const rows = agentRows([{ kind: 'claude', cwd: '/w/shop', sessionId: 'a' }], [])
    expect(rows).toEqual([
      { kind: 'claude', cwd: '/w/shop', folder: 'shop', sessionId: 'a', running: true, connected: false, name: 'shop' }
    ])
  })
  it('keeps a connected agent with its name, running or not, first in the list', () => {
    const rows = agentRows(
      [
        { kind: 'codex', cwd: '/w/app', sessionId: 'b' },
        { kind: 'claude', cwd: '/w/shop', sessionId: 'a' }
      ],
      [
        { name: 'Max', kind: 'claude', cwd: '/w/shop', sessionId: 'a' },
        { name: 'Old', kind: 'claude', cwd: '/w/old', sessionId: 'c' }
      ]
    )
    expect(rows.map((r) => [r.name, r.connected, r.running])).toEqual([
      ['Old', true, false],
      ['Max', true, true],
      ['app', false, true]
    ])
  })
})

describe("Kliv Helper's own permission", async () => {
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
