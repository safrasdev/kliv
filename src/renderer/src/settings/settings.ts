// The Settings page: plain code, no framework.
type AgentRow = {
  kind: 'claude' | 'codex'
  cwd: string
  folder: string
  sessionId: string | null
  chat: string | null
  running: boolean
  connected: boolean
  name: string
}

type View = {
  claude: boolean
  signedIn: boolean
  helper: boolean | null
  screen: boolean
  accessibility: boolean
  shake: boolean
  shortcut: string
  agents: AgentRow[]
}

type Api = {
  view: () => Promise<View | null>
  shake: (on: boolean) => Promise<void>
  agent: (row: AgentRow) => Promise<void>
  open: (page: 'screen' | 'accessibility' | 'helper') => Promise<void>
}

declare global {
  // eslint-disable-next-line typescript/consistent-type-definitions -- Window can only be extended as an interface
  interface Window {
    klivSettings: Api
  }
}

import { startLogo } from './logo'

const api = window.klivSettings
const KINDS = { claude: 'Claude Code', codex: 'Codex' }
const SHORT_KEYS: Record<string, string> = { Control: '⌃', Option: '⌥', Command: '⌘', Shift: '⇧' }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids)
  return node
}

function showStatus(id: string, isOk: boolean, title: string, good: string, bad: string, fix?: () => void): void {
  const row = document.getElementById(id)!
  // The green dot pops only when it just turned green, not on every look.
  const turned = row.dataset.ok === '0' && isOk
  row.dataset.ok = isOk ? '1' : '0'
  const dot = isOk ? (turned ? 'ok fresh' : 'ok') : 'no'
  const text = el('span', { className: 'who' }, el('b', { className: dot }, title), el('small', {}, isOk ? good : bad))
  row.replaceChildren(text, ...(fix && !isOk ? [el('button', { type: 'button', textContent: 'Open Settings', onclick: fix })] : []))
}

function agentRow(row: AgentRow): HTMLElement {
  const name = el('input', { type: 'text', value: row.name, placeholder: 'Name', spellcheck: false })
  const on = el('input', { type: 'checkbox', className: 'switch', checked: row.connected })
  const save = (): void => {
    const next = { ...row, name: name.value.trim(), connected: on.checked && name.value.trim() !== '' }
    on.checked = next.connected
    void api.agent(next)
  }
  name.addEventListener('change', save)
  on.addEventListener('change', save)
  const where = `${KINDS[row.kind]} · ${row.folder}${row.running ? ' · running now' : ''}`
  const line = el(
    'div',
    { className: 'row agent' },
    el('span', { className: 'who' }, el('b', {}, row.name), el('small', { title: row.cwd }, where)),
    el('span', { className: 'act' }, name, on)
  )
  line.dataset.find = `${row.name} ${row.folder} ${KINDS[row.kind]}`.toLowerCase()
  return line

}

/** Everything; `agents: false` keeps the agent list as it is (coming back to the window must not undo a switch). */
async function show(agents = true): Promise<void> {
  const view = await api.view()
  if (!view) {
    return
  }
  document.getElementById('shortcut')!.textContent = view.shortcut
    .split('+')
    .map((key) => SHORT_KEYS[key] ?? key)
    .join('')
  showStatus(
    'claude',
    view.claude && view.signedIn,
    'Claude Code',
    'Signed in. Kliv answers with it.',
    view.claude ? 'Installed, not signed in: run claude in a terminal once.' : 'Not found. Install Claude Code and sign in once.'
  )
  showStatus('screen', view.screen, 'Screen Recording', 'Kliv can see your screen.', 'Needed to see your screen.', () => void api.open('screen'))
  showStatus(
    'accessibility',
    view.accessibility,
    'Accessibility',
    'Kliv can point, click and pass your clicks through.',
    'Needed to point at buttons and click for you.',
    () => void api.open('accessibility')
  )
  showStatus(
    'helper',
    view.helper !== false,
    'Kliv Cursor',
    view.helper === null ? 'Can’t be checked right now.' : 'Can read and press buttons in a live guide.',
    'Needs Accessibility too, for live guides.',
    () => void api.open('helper')
  )
  const shake = document.getElementById('shake') as HTMLInputElement
  shake.checked = view.shake
  shake.onchange = () => void api.shake(shake.checked)
  if (!agents) {
    return
  }
  const list = document.getElementById('agents')!
  list.replaceChildren(
    ...(view.agents.length
      ? view.agents.map(agentRow)
      : [el('p', { className: 'empty', textContent: 'No Claude Code or Codex running right now. Start one in a terminal, then Refresh.' })])
  )
  filter()
}

startLogo(document.getElementById('logo') as HTMLCanvasElement)
/** Hides the rows that do not match; the rows stay, so a switch is never lost. */
function filter(): void {
  const words = (document.getElementById('search') as HTMLInputElement).value.trim().toLowerCase()
  for (const row of document.querySelectorAll<HTMLElement>('#agents .agent')) {
    row.hidden = words !== '' && !(row.dataset.find ?? '').includes(words)
  }
}

document.getElementById('search')!.addEventListener('input', filter)
document.getElementById('refresh')!.addEventListener('click', (event) => {
  const button = event.currentTarget as HTMLElement
  button.classList.add('spinning')
  void show().finally(() => setTimeout(() => button.classList.remove('spinning'), 350))
})
window.addEventListener('focus', () => void show(false))
void show()

export {}
