// One question, one headless Sonnet run: the picture, the words, the playbook, no tools, no files, no history on disk.
// The run is started when the ask bar opens and waits for the question, so its start-up is not felt.
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeCommand, toolPath } from '../claude'
import { klivData } from '../paths'
import { readAskAnswer, type AskAnswer, type AskQuestion } from '../../shared/kliv'
import { KLIV_PLAYBOOK } from './kliv-playbook'

const MODEL = 'claude-sonnet-5-5'
const EFFORT = 'low'
/** Searching only: it can not open an address, so nothing on the screen can send it anywhere. */
export const WEB_TOOL = 'WebSearch'
const TIMEOUT_MS = 120_000
/** A run nobody used is let go. */
const WARM_MS = 90_000

type Run = {
  child: ChildProcessWithoutNullStreams
  result: Promise<string>
  stop: (why: string) => void
  timer: NodeJS.Timeout
  onStep: (step: string) => void
  /** The answer as far as it is written; done with the whole of it. */
  onText: (text: string, isDone: boolean) => void
}

let warm: Run | null = null
let live: Run | null = null

/** What each run cost, in Kliv's folder (usage.jsonl): headless runs keep no chat file. */
export function noteAskUsage(
  event: Record<string, unknown>,
  ms: number,
  run: { kind: 'ask' | 'guide'; id: string }
): void {
  try {
    const line = {
      at: new Date().toISOString(),
      kind: run.kind,
      run: run.id,
      model: MODEL,
      usage: event.usage,
      usd: event.total_cost_usd,
      ms,
      is_error: event.is_error === true
    }
    appendFileSync(klivData('usage.jsonl'), `${JSON.stringify(line)}\n`)
  } catch {
    // Never in the way of an answer.
  }
}

/** Nothing of his settings. The cache for an hour costs more to fill than the one for five minutes, and these runs are
 * over in seconds (measured 2026-11-26: a question costs 35% less). Switching off telemetry looks lighter, but then
 * searching the web runs on the big model and costs twice as much. */
export function askAiEnv(): NodeJS.ProcessEnv {
  return {
    HOME: homedir(),
    USER: process.env.USER,
    LANG: 'en_US.UTF-8',
    PATH: toolPath(),
    ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
    FORCE_PROMPT_CACHING_5M: '1'
  }
}

function start(): Run {
  const cwd = join(app.getPath('userData'), 'ask')
  mkdirSync(cwd, { recursive: true })
  const args = [
    '-p',
    '--model',
    MODEL,
    '--effort',
    EFFORT,
    '--system-prompt',
    KLIV_PLAYBOOK,
    '--tools',
    WEB_TOOL,
    '--allowedTools',
    WEB_TOOL,
    '--strict-mcp-config',
    '--permission-mode',
    'dontAsk',
    '--setting-sources',
    '',
    '--settings',
    '{"disableAllHooks":true}',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--max-budget-usd',
    '0.5',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--include-partial-messages',
    '--verbose'
  ]
  const child = spawn(claudeCommand(), args, {
    cwd,
    env: askAiEnv(),
    stdio: ['pipe', 'pipe', 'pipe']
  })
  const run = {
    onStep: (_step: string): void => {},
    onText: (_text: string, _isDone: boolean): void => {}
  } as Run
  let written = ''
  let stopped = ''
  const stop = (why: string): void => {
    stopped ||= why
    child.kill('SIGTERM')
  }
  const started = Date.now()
  const result = new Promise<string>((resolve, reject) => {
    let buffer = ''
    let problem = ''
    let done: Record<string, unknown> | null = null
    child.stdin.on('error', () => {})
    child.stderr.on('data', (data: Buffer) => {
      problem = (problem + data.toString()).slice(-300)
    })
    child.stdout.on('data', (data: Buffer) => {
      buffer += data.toString()
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 1)
        try {
          const event = JSON.parse(line) as Record<string, unknown>
          if (searches(event)) {
            run.onStep('Searching the web')
          }
          const piece = textOf(event)
          if (piece === null) {
            // A new message: what came before was not the answer.
            written = ''
          } else if (piece) {
            written += piece
            run.onText(written, false)
          }
          if (event.type === 'result') {
            done = event
            noteAskUsage(event, Date.now() - started, { kind: 'ask', id: String(started) })
            child.kill('SIGTERM')
            finish()
          }
        } catch {
          // Not a whole event.
        }
      }
    })
    child.once('error', reject)
    // The answer counts as soon as it is there; the program takes most of a second more to close.
    const finish = (): void => {
      if (stopped) {
        reject(new Error(stopped))
      } else if (!done || done.is_error === true) {
        const words = typeof done?.result === 'string' ? done.result : problem
        reject(new Error(words.trim().slice(0, 140) || 'The AI did not start'))
      } else {
        resolve(typeof done.result === 'string' ? done.result : '')
      }
    }
    child.once('close', finish)
  })
  // Someone always listens, or a run that is let go would count as an unhandled rejection.
  result.catch(() => {})
  const timer = setTimeout(() => {
    if (warm?.child === child) {
      warm = null
      stop('Stopped')
    }
  }, WARM_MS)
  return Object.assign(run, { child, result, stop, timer })
}

export function warmKlivAi(): void {
  if (!warm && !live) {
    let run: Run
    try {
      run = start()
    } catch {
      // No Claude Code: the question itself says so.
      return
    }
    warm = run
    void run.result.catch(() => {
      if (warm === run) {
        warm = null
      }
    })
  }
}

function message({ question, jpeg, notes, earlier }: AskQuestion): string {
  const past = earlier.map((turn) => `Q: ${turn.question}\nA: ${turn.answer}`).join('\n')
  const today = new Date().toLocaleDateString('en-GB', { dateStyle: 'full' })
  const text = `Today is ${today}.\n${past ? `EARLIER (the screen may have changed)\n${past}\n\n` : ''}${notes}\n\nQUESTION: ${question}`
  const content = [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: Buffer.from(jpeg).toString('base64')
      }
    },
    { type: 'text', text }
  ]
  return `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`
}

/** A piece of the answer being written; null when a new message starts; '' for anything else. */
function textOf(event: Record<string, unknown>): string | null {
  if (event.type !== 'stream_event') {
    return ''
  }
  const inner = event.event as { type?: string; delta?: { type?: string; text?: string } }
  if (inner?.type === 'message_start') {
    return null
  }
  return inner?.type === 'content_block_delta' && inner.delta?.type === 'text_delta'
    ? String(inner.delta.text ?? '')
    : ''
}

/** Did this part of the run start a search? */
function searches(event: Record<string, unknown>): boolean {
  const message = event.message as { content?: { type?: string; name?: string }[] } | undefined
  return (
    event.type === 'assistant' &&
    (message?.content ?? []).some((part) => part.type === 'tool_use' && part.name === WEB_TOOL)
  )
}

export async function askKliv(
  question: AskQuestion,
  onStep: (step: string) => void,
  onText: (text: string, isDone: boolean) => void = () => {}
): Promise<AskAnswer> {
  if (live) {
    throw new Error('It is answering')
  }
  const run = warm ?? start()
  warm = null
  live = run
  run.onStep = onStep
  run.onText = onText
  clearTimeout(run.timer)
  const late = setTimeout(() => run.stop('It took too long'), TIMEOUT_MS)
  try {
    run.child.stdin.end(message(question))
    const answer = await run.result
    onText(answer, true)
    return readAskAnswer(answer)
  } finally {
    clearTimeout(late)
    if (live === run) {
      live = null
    }
  }
}

/** Stops the answer and lets a waiting run go. */
export function stopKlivAi(): void {
  for (const run of [live, warm]) {
    if (run) {
      clearTimeout(run.timer)
      run.stop('Stopped')
    }
  }
  live = null
  warm = null
}
