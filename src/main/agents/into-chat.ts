// How a /call question reaches the agent's real chat (see deliver.ts): the send command from settings when the user
// set one, else the Terminal or iTerm tab the agent runs in. The screenshot goes to a file the agent can open.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Deliver } from '../kliv/kliv-call'
import { deliveryText, sendWithCommand, typeIntoTerminal } from './deliver'
import { findAgents } from './find'

const KEEP_SHOTS = 20

function saveShot(dir: string, n: number, jpeg: Uint8Array): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `ask-${Date.now()}-${n}.jpg`)
  writeFileSync(file, jpeg, { mode: 0o600 })
  const old = readdirSync(dir)
    .map((name) => join(dir, name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    .slice(KEEP_SHOTS)
  for (const one of old) {
    rmSync(one, { force: true })
  }
  return file
}

export function intoChat(options: { cli: () => string | null; command: () => string[] | null; shots: string }): Deliver {
  return async (agent, { n, question, text }) => {
    const cli = options.cli()
    if (!cli) {
      return 'none'
    }
    const line = deliveryText({
      n,
      question: text,
      notes: question.notes,
      shot: saveShot(options.shots, n, question.jpeg),
      cli
    })
    const command = options.command()
    if (command && agent.chat) {
      const state = await sendWithCommand(command, agent.chat, `kliv:${n}:${agent.chat}@${Date.now()}`, line)
      if (state === 'sent') {
        return state
      }
    }
    const live = (await findAgents()).find(
      (one) => one.kind === agent.kind && one.sessionId !== null && one.sessionId === agent.sessionId
    )
    return live ? typeIntoTerminal(live.pid, line) : 'none'
  }
}
