// Putting a /call question into the agent's real chat, and the way its answer comes back to Kliv:
//  - a send command the user set (settings.json "deliver": an argv with {chat} and {key}; the text on stdin), for
//    an app that runs its agents' chats and can take a message into one;
//  - else the Terminal or iTerm tab the agent runs in: the question is typed there, as if the user typed it.
// The agent answers with the small `kliv` command Kliv installs (kliv say --ask N "answer").
import { execFile, spawn } from 'node:child_process'

export type SendState = 'sent' | 'none' | 'failed'

export function fillCommand(template: string[], values: { chat: string; key: string }): string[] {
  return template.map((part) => part.replaceAll('{chat}', values.chat).replaceAll('{key}', values.key))
}

/** Exit 0 is sent, unless the last JSON line says otherwise ({"state": "none"} = no such chat open). */
export function readSendState(stdout: string, code: number | null): SendState {
  if (code !== 0) {
    return 'failed'
  }
  const last = stdout.trim().split('\n').reverse().find((line) => line.trim().startsWith('{'))
  if (!last) {
    return 'sent'
  }
  try {
    const state = (JSON.parse(last) as { state?: unknown }).state
    return state === undefined || state === 'sent' ? 'sent' : state === 'none' ? 'none' : 'failed'
  } catch {
    return 'sent'
  }
}

/** One line: a terminal sends a line the moment it ends. */
export function deliveryText(ask: { n: number; question: string; notes: string; shot: string; cli: string }): string {
  return [
    `[KLIV · ask ${ask.n}] The user asked you in Kliv, the helper on their screen, and waits there.`,
    `QUESTION: ${ask.question}`,
    `Their screen now: ${ask.shot} (open it to see what they see).`,
    ask.notes ? `Where they point: ${ask.notes}.` : '',
    `Do the work it needs, then answer once, short and plain, by running: "${ask.cli}" say --ask ${ask.n} "your answer"`,
    '(to point at a thing on their screen, end that line with [[x,y,w,h]] in thousandths of the screenshot).'
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
}

export function sendWithCommand(command: string[], chat: string, key: string, text: string): Promise<SendState> {
  return new Promise((resolve) => {
    const [file, ...args] = fillCommand(command, { chat, key })
    if (!file) {
      resolve('failed')
      return
    }
    const child = spawn(file, args, { stdio: ['pipe', 'pipe', 'ignore'] })
    let out = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), 45_000)
    child.stdout.on('data', (data: Buffer) => {
      out += data.toString()
    })
    child.stdin.on('error', () => {})
    child.once('error', () => {
      clearTimeout(timer)
      resolve('failed')
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      resolve(readSendState(out, code))
    })
    child.stdin.end(text)
  })
}

export function ttyOf(psOut: string): string | null {
  const tty = psOut.trim()
  return /^ttys?\d+$/.test(tty) ? `/dev/${tty}` : null
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) =>
    execFile(file, args, { timeout: 15_000 }, (_error, out) => resolve(String(out ?? '').trim()))
  )
}

// The text and the tty come as arguments, never inside the script.
const TERMINAL = `on run argv
  tell application "Terminal"
    repeat with w in windows
      repeat with t in tabs of w
        if tty of t is item 2 of argv then
          do script (item 1 of argv) in t
          return "sent"
        end if
      end repeat
    end repeat
  end tell
  return "none"
end run`

const ITERM = `on run argv
  tell application "iTerm2"
    repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          if tty of s is item 2 of argv then
            tell s to write text (item 1 of argv)
            return "sent"
          end if
        end repeat
      end repeat
    end repeat
  end tell
  return "none"
end run`

/** Types the line into the Terminal or iTerm tab the process runs in, and presses Return. */
export async function typeIntoTerminal(pid: number, text: string): Promise<SendState> {
  const tty = ttyOf(await run('/bin/ps', ['-o', 'tty=', '-p', String(pid)]))
  if (!tty) {
    return 'none'
  }
  for (const [app, script] of [
    ['Terminal', TERMINAL],
    ['iTerm2', ITERM]
  ] as const) {
    // Only an app that is open: asking a closed one would start it.
    if ((await run('/usr/bin/pgrep', ['-x', app])) === '') {
      continue
    }
    if ((await run('/usr/bin/osascript', ['-e', script, text, tty])) === 'sent') {
      return 'sent'
    }
  }
  return 'none'
}

/** The command agents answer with: plain sh and curl, so it runs on any Mac. */
export const CLI_SCRIPT = `#!/bin/sh
# kliv say --ask N "answer"   (or the answer on stdin): answers the question Kliv put in your chat.
# kliv say "text"             a card of your own on the user's screen.
DIR="$HOME/Library/Application Support/Kliv/wire"
[ "$1" = "say" ] || { echo 'usage: kliv say [--ask N] "text"' >&2; exit 2; }
shift
ASK=""
if [ "$1" = "--ask" ]; then ASK="$2"; shift 2; fi
FROM="\${KLIV_FROM:-agent}"
if [ $# -gt 0 ]; then TEXT="$*"; else TEXT="$(cat)"; fi
PORT="$(cat "$DIR/port" 2>/dev/null)"; TOKEN="$(cat "$DIR/token" 2>/dev/null)"
[ -n "$PORT" ] || { echo "Kliv is not running" >&2; exit 1; }
printf '%s' "$TEXT" | curl -s --fail -X POST -H "Authorization: Bearer $TOKEN" \\
  --data-binary @- "http://127.0.0.1:$PORT/say?ask=$ASK&from=$FROM" || { echo "Kliv did not take it" >&2; exit 1; }
`
