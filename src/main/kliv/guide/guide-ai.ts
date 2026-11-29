// The guide's AI: one headless run that stays open for the whole guide, with the guide's tools and nothing else.
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { claudeCommand, toolPath } from '../../claude'
import { WEB_TOOL, askAiEnv, noteAskUsage } from '../kliv-ai'
import { GUIDE_PLAYBOOK } from './guide-playbook'
import { GUIDE_TOOLS } from './guide-tools'
import { startGuideMcp, type GuideMcp, type ToolCall } from './guide-mcp'

const MODEL = 'claude-sonnet-5-5'
const EFFORT = 'medium'
const MOST_USD = '3'

export type GuidePart =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }

export type GuideAi = {
  send: (parts: GuidePart[]) => void
  close: () => void
}

/** Who drives a guide: it gets the session's tools and says when each of its turns is over (`turn`). */
export type GuideDriver = (
  tool: ToolCall,
  on: { turn: (text: string) => void; gone: (why: string) => void }
) => Promise<GuideAi>

/** Who drives: Kliv's own AI (null) or a connected agent's session. The tools come through a tiny MCP server of this
 * guide's own. */
export function driverFor(as: GuideAs | null): GuideDriver {
  return async (tool, on) => {
    const mcp = await startGuideMcp(tool)
    const ai = startGuideAi(mcp, on, as)
    return {
      send: ai.send,
      close: () => {
        ai.close()
        mcp.close()
      }
    }
  }
}

export const klivDriver: GuideDriver = driverFor(null)

/** A connected agent drives instead of Kliv's own AI: its own session (a copy, never its real one), folder and model. */
export type GuideAs = { sessionId: string; cwd: string }

/** The guide's tools and their secret, in a file only this user can read: on the command line every process on the
 * Mac could read the secret. */
export function writeMcpConfig(mcp: GuideMcp): string {
  const dir = mkdtempSync(join(tmpdir(), 'kliv-guide-'))
  chmodSync(dir, 0o700)
  const file = join(dir, 'mcp.json')
  const servers = {
    kliv: { type: 'http', url: mcp.url, headers: { Authorization: `Bearer ${mcp.secret}` } }
  }
  writeFileSync(file, JSON.stringify({ mcpServers: servers }), { mode: 0o600 })
  return file
}

export function guideArgs(configFile: string, as: GuideAs | null): string[] {
  const tools = GUIDE_TOOLS.map((tool) => `mcp__kliv__${tool.name}`)
  const who = as
    ? ['--resume', as.sessionId, '--fork-session', '--append-system-prompt', GUIDE_PLAYBOOK]
    : ['--model', MODEL, '--effort', EFFORT, '--system-prompt', GUIDE_PLAYBOOK, '--tools', WEB_TOOL]
  const quiet = as ? [] : ['--strict-mcp-config', '--setting-sources', '', '--settings', '{"disableAllHooks":true}', '--disable-slash-commands']
  return [
    '-p',
    ...who,
    ...quiet,
    '--mcp-config',
    configFile,
    '--allowedTools',
    [...(as ? [] : [WEB_TOOL]), ...tools].join(','),
    '--permission-mode',
    'dontAsk',
    '--no-session-persistence',
    // A resumed session's limit counts its whole history; only Kliv's own AI gets one.
    ...(as ? [] : ['--max-budget-usd', MOST_USD]),
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose'
  ]
}

export function startGuideAi(
  mcp: GuideMcp,
  on: { turn: (text: string) => void; gone: (why: string) => void },
  as: GuideAs | null = null
): GuideAi {
  const cwd = as?.cwd ?? join(app.getPath('userData'), 'ask')
  mkdirSync(cwd, { recursive: true })
  const configFile = writeMcpConfig(mcp)
  const args = guideArgs(configFile, as)
  const env = { ...(as ? { ...process.env, PATH: toolPath() } : askAiEnv()), ENABLE_TOOL_SEARCH: 'false', MCP_TOOL_TIMEOUT: '300000' }
  const child: ChildProcessWithoutNullStreams = spawn(claudeCommand(), args, {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe']
  })
  let isClosed = false
  const runId = String(Date.now())
  let buffer = ''
  let problem = ''
  let turnStart = Date.now()
  const gone = (why: string): void => {
    if (!isClosed) {
      isClosed = true
      on.gone(why)
    }
  }
  child.stdin.on('error', () => {})
  child.stderr.on('data', (data: Buffer) => {
    problem = (problem + data.toString()).slice(-300)
  })
  child.stdout.on('data', (data: Buffer) => {
    buffer += data.toString()
    for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      let event: Record<string, unknown>
      try {
        event = JSON.parse(line) as Record<string, unknown>
      } catch {
        continue
      }
      if (event.type !== 'result' || isClosed) {
        continue
      }
      noteAskUsage(event, Date.now() - turnStart, { kind: 'guide', id: runId })
      const text = typeof event.result === 'string' ? event.result.trim() : ''
      if (event.is_error === true) {
        gone(text.slice(0, 160) || 'The AI stopped')
      } else {
        on.turn(text)
      }
    }
  })
  child.once('error', (error) => gone(error.message))
  child.once('close', () => {
    rmSync(dirname(configFile), { recursive: true, force: true })
    gone(problem.trim().slice(0, 160) || 'The AI stopped')
  })
  return {
    send: (parts) => {
      turnStart = Date.now()
      child.stdin.write(
        `${JSON.stringify({ type: 'user', message: { role: 'user', content: parts } })}\n`
      )
    },
    close: () => {
      isClosed = true
      child.kill('SIGTERM')
    }
  }
}
