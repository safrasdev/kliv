// The AI agents running on this Mac right now (Claude Code and Codex), with the folder each works in and the session
// it is on, so Kliv can hand one of them a question with /call.
import { execFile } from 'node:child_process'
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

export type AgentKind = 'claude' | 'codex'

export type Agent = {
  kind: AgentKind
  pid: number
  cwd: string
  sessionId: string | null
}

const SESSION = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
/** Runs that answer once and quit (Kliv's own among them) are not agents someone works with. */
const HEADLESS = new Set(['-p', '--print', 'exec', 'mcp', 'app-server'])

/** `ps -axo pid=,command=` → the interactive agents in it. */
export function readPs(text: string): { pid: number; kind: AgentKind; args: string[] }[] {
  return text.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\S+)(.*)$/.exec(line)
    const kind = m ? basename(m[2]) : ''
    if (!m || (kind !== 'claude' && kind !== 'codex')) {
      return []
    }
    const args = m[3].trim() ? m[3].trim().split(/\s+/) : []
    return args.some((arg) => HEADLESS.has(arg)) ? [] : [{ pid: Number(m[1]), kind, args }]
  })
}

export function sessionFromArgs(args: string[]): string | null {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    const inline = /^--(?:resume|session-id)=(.+)$/.exec(arg)
    const next = ['--resume', '-r', '--session-id', 'resume'].includes(arg) ? args[i + 1] : undefined
    const id = SESSION.exec(inline?.[1] ?? next ?? '')?.[0]
    if (id) {
      return id
    }
  }
  return null
}

/** Claude Code keeps a folder's sessions in ~/.claude/projects/<the path with every other character a dash>. */
export function claudeProjectDir(home: string, cwd: string): string {
  return join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'))
}

export function newestFile(dir: string, ext: string): string | null {
  if (!existsSync(dir)) {
    return null
  }
  let best: { path: string; at: number } | null = null
  const walk = (at: string, depth: number): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name)
      if (entry.isDirectory() && depth < 4) {
        walk(path, depth + 1)
      } else if (entry.isFile() && entry.name.endsWith(ext)) {
        const time = statSync(path).mtimeMs
        if (!best || time > best.at) {
          best = { path, at: time }
        }
      }
    }
  }
  walk(dir, 0)
  return (best as { path: string } | null)?.path ?? null
}

/** The newest Codex session started in this folder. */
function codexSession(home: string, cwd: string): string | null {
  const root = join(home, '.codex', 'sessions')
  const files: { path: string; at: number }[] = []
  const walk = (at: string, depth: number): void => {
    for (const entry of existsSync(at) ? readdirSync(at, { withFileTypes: true }) : []) {
      const path = join(at, entry.name)
      if (entry.isDirectory() && depth < 4) {
        walk(path, depth + 1)
      } else if (entry.name.endsWith('.jsonl')) {
        files.push({ path, at: statSync(path).mtimeMs })
      }
    }
  }
  walk(root, 0)
  for (const { path } of files.sort((a, b) => b.at - a.at).slice(0, 40)) {
    const first = readFileSync(path, 'utf8').split('\n', 1)[0]
    if (first.includes(JSON.stringify(cwd).slice(1, -1))) {
      return SESSION.exec(basename(path))?.[0] ?? null
    }
  }
  return null
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) =>
    execFile(file, args, { timeout: 5000, maxBuffer: 8 * 1024 * 1024 }, (_error, out) =>
      resolve(String(out ?? ''))
    )
  )
}

async function cwdOf(pid: number): Promise<string | null> {
  const out = await run('/usr/sbin/lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
  return out.split('\n').find((line) => line.startsWith('n'))?.slice(1) ?? null
}

export async function findAgents(home = homedir()): Promise<Agent[]> {
  const found = readPs(await run('/bin/ps', ['-axo', 'pid=,command=']))
  const agents = await Promise.all(
    found.map(async ({ pid, kind, args }): Promise<Agent | null> => {
      const cwd = await cwdOf(pid)
      if (!cwd) {
        return null
      }
      const fromFile =
        kind === 'claude'
          ? SESSION.exec(basename(newestFile(claudeProjectDir(home, cwd), '.jsonl') ?? ''))?.[0]
          : codexSession(home, cwd)
      return { kind, pid, cwd, sessionId: sessionFromArgs(args) ?? fromFile ?? null }
    })
  )
  return agents.filter((agent): agent is Agent => agent !== null)
}

/** The session can still be resumed. */
export function sessionExists(agent: { kind: AgentKind; cwd: string; sessionId: string | null }, home = homedir()): boolean {
  if (!agent.sessionId) {
    return false
  }
  if (agent.kind === 'claude') {
    return existsSync(join(claudeProjectDir(home, agent.cwd), `${agent.sessionId}.jsonl`))
  }
  return newestFile(join(home, '.codex', 'sessions'), `${agent.sessionId}.jsonl`) !== null
}

/** A saved agent session, running now or not: any of them can be called, as a copy. */
export type Session = {
  kind: AgentKind
  sessionId: string
  cwd: string
  /** The name it was given (Claude Code: /rename, or its app's chat name). */
  title: string | null
  firstText: string | null
  changedAt: number
}

const RECENT_DAYS = 14
const MOST_SESSIONS = 40
/** The start says where and how a session runs; the end holds its newest name (it is written again and again). */
const HEAD_BYTES = 64 * 1024
const TAIL_BYTES = 256 * 1024
/** Started by a program, not a person: Kliv's own runs, scripts, automations. */
const HEADLESS_ENTRY = new Set(['sdk-cli', 'sdk-ts', 'sdk-py'])

function readPart(file: string, from: 'start' | 'end', bytes: number): string {
  const fd = openSync(file, 'r')
  try {
    const size = statSync(file).size
    const length = Math.min(bytes, size)
    const buffer = Buffer.alloc(length)
    readSync(fd, buffer, 0, length, from === 'start' ? 0 : size - length)
    return buffer.toString('utf8')
  } finally {
    closeSync(fd)
  }
}

function lines(text: string): Record<string, unknown>[] {
  return text.split('\n').flatMap((line) => {
    try {
      const event = JSON.parse(line) as unknown
      return event && typeof event === 'object' ? [event as Record<string, unknown>] : []
    } catch {
      return []
    }
  })
}

export function readSessionHead(text: string): { entry: string | null; cwd: string | null; firstText: string | null } {
  let entry: string | null = null
  let cwd: string | null = null
  let firstText: string | null = null
  for (const event of lines(text)) {
    entry ??= typeof event.entrypoint === 'string' ? event.entrypoint : null
    cwd ??= typeof event.cwd === 'string' ? event.cwd : null
    if (firstText === null && event.type === 'user') {
      const content = (event.message as { content?: unknown } | undefined)?.content
      const words = typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join(' ')
          : ''
      firstText = words.replace(/\s+/g, ' ').trim().slice(0, 80) || null
    }
  }
  return { entry, cwd, firstText }
}

export function readSessionTail(text: string): string | null {
  let title: string | null = null
  for (const event of lines(text)) {
    if (event.type === 'custom-title' && typeof event.customTitle === 'string' && event.customTitle.trim()) {
      title = event.customTitle.trim()
    }
  }
  return title
}

/** Named Claude Code sessions changed lately, newest first, without headless runs. An unnamed one is listed only
 * while it runs (`running`): unnamed sessions are mostly runs that programs start. */
export function listSessions(home = homedir(), now = Date.now(), running: ReadonlySet<string> = new Set()): Session[] {
  const root = join(home, '.claude', 'projects')
  const files: { file: string; at: number }[] = []
  for (const dir of existsSync(root) ? readdirSync(root, { withFileTypes: true }) : []) {
    if (!dir.isDirectory()) {
      continue
    }
    for (const name of readdirSync(join(root, dir.name))) {
      const id = SESSION.exec(name)?.[0]
      if (id && name === `${id}.jsonl`) {
        const file = join(root, dir.name, name)
        const at = statSync(file).mtimeMs
        if (now - at < RECENT_DAYS * 86_400_000) {
          files.push({ file, at })
        }
      }
    }
  }
  const sessions: Session[] = []
  for (const { file, at } of files.sort((a, b) => b.at - a.at)) {
    if (sessions.length >= MOST_SESSIONS) {
      break
    }
    const head = readSessionHead(readPart(file, 'start', HEAD_BYTES))
    if (!head.cwd || (head.entry && HEADLESS_ENTRY.has(head.entry))) {
      continue
    }
    const sessionId = basename(file, '.jsonl')
    const title = readSessionTail(readPart(file, 'end', TAIL_BYTES))
    if (title || running.has(sessionId)) {
      sessions.push({ kind: 'claude', sessionId, cwd: head.cwd, title, firstText: head.firstText, changedAt: at })
    }
  }
  return sessions
}
