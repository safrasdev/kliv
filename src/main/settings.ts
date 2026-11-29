// Kliv's Settings window: is Claude Code there, the two macOS permissions, shake on or off, and the agents on this Mac
// with a switch and a name each.
import { BrowserWindow, app, ipcMain, shell, systemPreferences } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { execFile } from 'node:child_process'
import { findClaude, toolPath } from './claude'
import { klivHelperAppPath, resolveKlivHelperExecutablePath } from './computer/macos-native/macos-native-provider-paths'
import { findAgents, type AgentKind } from './agents/find'
import { readConnected, writeConnected, type Connected } from './agents/store'
import { klivData } from './paths'

export const SHORTCUT = 'Control+Option+K'

export type Settings = { shake: boolean }

export type AgentRow = {
  kind: AgentKind
  cwd: string
  folder: string
  sessionId: string | null
  running: boolean
  connected: boolean
  name: string
}

export type SettingsView = {
  claude: boolean
  /** Installed and signed in. */
  signedIn: boolean
  /** Kliv Cursor's own Accessibility; null when it can not be told (helper missing, Mac locked). */
  helper: boolean | null
  screen: boolean
  accessibility: boolean
  shake: boolean
  shortcut: string
  agents: AgentRow[]
}

const PAGES = {
  screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
}

/** `kliv-helper --permission-status` → is Accessibility granted to the helper itself. */
export function readHelperAccess(out: string): boolean | null {
  try {
    const status = JSON.parse(out.trim()) as { accessibility?: string; sessionLocked?: boolean }
    return status.sessionLocked === true ? null : status.accessibility === 'granted'
  } catch {
    return null
  }
}

/** `claude auth status` → signed in or not. */
export function readSignedIn(out: string): boolean {
  try {
    return (JSON.parse(out) as { loggedIn?: unknown }).loggedIn === true
  } catch {
    return false
  }
}

function output(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) =>
    execFile(file, args, { timeout: 8000, env: { ...process.env, PATH: toolPath() } }, (_error, out) =>
      resolve(String(out ?? ''))
    )
  )
}

const settingsFile = (): string => klivData('settings.json')
export const agentsFile = (): string => klivData('agents.json')

export function isFirstRun(): boolean {
  return !existsSync(settingsFile())
}

export function readSettings(): Settings {
  try {
    const saved = JSON.parse(readFileSync(settingsFile(), 'utf8')) as Partial<Settings>
    return { shake: saved.shake !== false }
  } catch {
    return { shake: true }
  }
}

function saveSettings(settings: Settings): void {
  writeFileSync(settingsFile(), `${JSON.stringify(settings, null, 2)}\n`)
}

export function saveShake(on: boolean): void {
  saveSettings({ ...readSettings(), shake: on })
}

/** The agents running now and the ones switched on, one row each (same session = same row). */
export function agentRows(running: Omit<AgentRow, 'folder' | 'running' | 'connected' | 'name'>[], connected: Connected[]): AgentRow[] {
  const key = (one: { kind: AgentKind; cwd: string; sessionId: string | null }): string =>
    `${one.kind}:${one.sessionId ?? one.cwd}`
  const rows = new Map<string, AgentRow>()
  for (const one of connected) {
    rows.set(key(one), { ...one, folder: basename(one.cwd), running: false, connected: true })
  }
  for (const one of running) {
    const had = rows.get(key(one))
    rows.set(key(one), {
      kind: one.kind,
      cwd: one.cwd,
      sessionId: one.sessionId,
      folder: basename(one.cwd),
      running: true,
      connected: had?.connected ?? false,
      name: had?.name ?? basename(one.cwd)
    })
  }
  return [...rows.values()].sort((a, b) => Number(b.connected) - Number(a.connected) || a.folder.localeCompare(b.folder))
}

async function view(): Promise<SettingsView> {
  const claude = findClaude()
  const helper = resolveKlivHelperExecutablePath()
  const [running, auth, helperOut] = await Promise.all([
    findAgents(),
    claude ? output(claude, ['auth', 'status', '--json']) : Promise.resolve(''),
    helper ? output(helper, ['--permission-status']) : Promise.resolve('')
  ])
  return {
    claude: claude !== null,
    signedIn: readSignedIn(auth),
    helper: helper ? readHelperAccess(helperOut) : null,
    screen: systemPreferences.getMediaAccessStatus('screen') === 'granted',
    accessibility: systemPreferences.isTrustedAccessibilityClient(false),
    shake: readSettings().shake,
    shortcut: SHORTCUT,
    agents: agentRows(running, readConnected(agentsFile()))
  }
}

let window: BrowserWindow | null = null

export function openSettings(): void {
  if (window && !window.isDestroyed()) {
    window.show()
    window.focus()
    return
  }
  window = new BrowserWindow({
    width: 520,
    height: 640,
    title: 'Kliv',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#141416',
    show: false,
    webPreferences: {
      preload: join(app.getAppPath(), 'out', 'preload', 'settings.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  window.once('ready-to-show', () => window?.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // A file dropped on the window must not load in it, with the Settings bridge attached.
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/settings.html`)
  } else {
    void window.loadFile(join(app.getAppPath(), 'out', 'renderer', 'settings.html'))
  }
  if (isFirstRun()) {
    saveSettings(readSettings())
  }
}

export function registerSettings(onShake: (on: boolean) => void): void {
  const mine = (sender: Electron.WebContents): boolean => window !== null && !window.isDestroyed() && sender === window.webContents
  ipcMain.handle('settings:view', (event) => (mine(event.sender) ? view() : null))
  ipcMain.handle('settings:shake', (event, on: unknown) => {
    if (mine(event.sender) && typeof on === 'boolean') {
      saveShake(on)
      onShake(on)
    }
  })
  ipcMain.handle('settings:agent', (event, row: unknown) => {
    const r = row as Partial<AgentRow> | null
    if (!mine(event.sender) || !r || (r.kind !== 'claude' && r.kind !== 'codex') || typeof r.cwd !== 'string') {
      return
    }
    const name = String(r.name ?? '').trim().slice(0, 40)
    const others = readConnected(agentsFile()).filter(
      (one) => !(one.kind === r.kind && (one.sessionId ?? one.cwd) === (r.sessionId ?? r.cwd))
    )
    const next = r.connected && name ? [...others, { name, kind: r.kind, cwd: r.cwd, sessionId: r.sessionId ?? null }] : others
    writeConnected(agentsFile(), next)
  })
  ipcMain.handle('settings:open', (event, page: unknown) => {
    if (mine(event.sender) && page === 'helper') {
      // The helper's own permission window puts it in the list and walks the user through it.
      // Opened as an app (not as a child of Kliv), so macOS shows its window and lists it under its own name.
      if (resolveKlivHelperExecutablePath()) {
        execFile('/usr/bin/open', ['-n', klivHelperAppPath(), '--args', '--permission', 'accessibility'], () => {})
      }
      return
    }
    if (mine(event.sender) && (page === 'screen' || page === 'accessibility')) {
      if (page === 'accessibility') {
        systemPreferences.isTrustedAccessibilityClient(true)
      }
      void shell.openExternal(PAGES[page])
    }
  })
}
