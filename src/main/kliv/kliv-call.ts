// Calling a connected agent into Kliv: "/call max", or just "get Max", and that agent answers in Kliv from a copy of
// its own session, with its own memory and folder; "/call kliv" gives Kliv back. Kliv's own AI stays the default.
import type { WebContents } from 'electron'
import { readAskAnswer, type AskAnswer, type AskQuestion } from '../../shared/kliv'
import { sessionExists } from '../agents/find'
import { runAgent } from '../agents/run'
import { connectedNamed, type Connected } from '../agents/store'

const KLIV = 'kliv'

export type KlivNote = { from: string; answer: AskAnswer }

let called: Connected | null = null
let listAgents: () => Connected[] = () => []
let canResume: (agent: Connected) => boolean = sessionExists
let tellWho: (name: string | null) => void = () => {}
let showNote: (note: KlivNote) => void = () => {}
/** Questions whose asker left: their answers come as a card of their own. */
const detached = new Set<number>()
let asks = 0
let live: number | null = null

/** Who answers in Kliv now: null is Kliv itself. */
export function klivCalled(): string | null {
  return called?.name ?? null
}

/** The called agent as it is in Settings now: switched off or gone there means Kliv answers again. */
export function calledAgent(): Connected | null {
  if (called && !stillConnected(called)) {
    setCalled(null)
  }
  return called
}

const sameAgent = (a: Connected, b: Connected): boolean =>
  a.kind === b.kind && (a.sessionId ?? a.cwd) === (b.sessionId ?? b.cwd)

function stillConnected(agent: Connected): Connected | null {
  return listAgents().find((one) => sameAgent(one, agent)) ?? null
}

/** The layer is told who answers (its name tag), and how a late answer is shown; the agents come from Settings. */
export function wireKlivCall(
  who: (name: string | null) => void,
  note: (note: KlivNote) => void,
  agents: () => Connected[],
  resumable: (agent: Connected) => boolean = sessionExists
): void {
  tellWho = who
  showNote = note
  listAgents = agents
  canResume = resumable
}

function setCalled(agent: Connected | null): void {
  called = agent
  tellWho(agent?.name ?? null)
}

/**
 * "/call max", "/call max look at this", "/call kliv"; null when it is not one. The name is the longest connected
 * name the words start with; with none, the first word (and the user is then told it is not connected).
 */
export function readCall(question: string, names: string[]): { name: string; rest: string } | null {
  const m = /^\/call\s+(.+)$/is.exec(question.trim())
  if (!m) {
    return null
  }
  const words = m[1].trim()
  const low = words.toLowerCase()
  const name = [...names, KLIV]
    .filter((one) => {
      const c = one.toLowerCase()
      return low === c || (low.startsWith(c) && /[\s:,-]/.test(low[c.length]))
    })
    .sort((a, b) => b.length - a.length)[0]
  const taken = name ?? words.split(/[\s:,]/)[0]
  return { name: taken, rest: words.slice(taken.length).replace(/^[\s:,-]+/, '').trim() }
}

/** Kliv's own AI said: hand over to this agent. */
export function wantsCall({ blocks }: AskAnswer): string | null {
  const m = blocks.length === 1 ? /^\[\[\s*call\s+(.+?)\s*\]\]$/i.exec(blocks[0].text) : null
  return m ? m[1] : null
}

function said(text: string): AskAnswer {
  return { blocks: [{ kind: 'text', text, n: null, place: null }] }
}

function notConnected(name: string): AskAnswer {
  const names = listAgents().map((agent) => agent.name)
  return said(
    `No agent called “${name}” is connected.${names.length ? ` Connected: ${names.join(', ')}.` : ' Connect one in Kliv’s Settings.'} Kliv answers.`
  )
}

function questionText(question: AskQuestion, text: string): string {
  const earlier = question.earlier.map((turn) => `Q: ${turn.question}\nA: ${turn.answer}`).join('\n')
  return [
    question.notes ? `Where they point: ${question.notes}` : '',
    earlier ? `Earlier in Kliv:\n${earlier}` : '',
    `QUESTION: ${text}`
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** The question to the called agent; its answer comes back as Kliv's answer. */
async function askAgent(
  sender: WebContents,
  agent: Connected,
  question: AskQuestion,
  text: string
): Promise<AskAnswer> {
  if (!canResume(agent)) {
    setCalled(null)
    return said(`${agent.name}’s session has ended, so it can not be asked. Kliv answers again.`)
  }
  asks += 1
  const n = asks
  live = n
  const onStep = (step: string): void => {
    if (!detached.has(n)) {
      sender.send('kliv:step', step)
    }
  }
  onStep(`${agent.name} is on it…`)
  const answer = await runAgent(agent, { text: questionText(question, text), jpeg: question.jpeg }, onStep)
    .then(readAskAnswer)
    .catch((error: unknown) => said(`${agent.name}: ${error instanceof Error ? error.message : 'no answer'}`))
    .finally(() => {
      if (live === n) {
        live = null
      }
    })
  if (detached.delete(n)) {
    // They left while it worked: the answer comes as a card of its own.
    showNote({ from: agent.name, answer })
    throw new Error('Stopped')
  }
  return answer
}

/**
 * One question in Kliv: to the called agent, a "/call", or Kliv's own AI (`own`). When Kliv's AI answers only
 * [[call Name]], the user is told to type /call: only they hand their screen to an agent.
 */
export async function routeAsk(
  sender: WebContents,
  question: AskQuestion,
  own: () => Promise<AskAnswer>
): Promise<AskAnswer> {
  const agents = listAgents()
  const call = question.question.trim().startsWith('/call')
    ? readCall(question.question, agents.map((agent) => agent.name))
    : null
  if (call) {
    if (call.name.toLowerCase() === KLIV) {
      setCalled(null)
      return said('Kliv is back.')
    }
    const agent = connectedNamed(agents, call.name)
    if (!agent) {
      return notConnected(call.name)
    }
    setCalled(agent)
    return call.rest
      ? askAgent(sender, agent, question, call.rest)
      : said(`${agent.name} is here. Ask away. (/call kliv gives Kliv back.)`)
  }
  if (called) {
    const now = stillConnected(called)
    if (now) {
      setCalled(now)
      return askAgent(sender, now, question, question.question)
    }
    const name = called.name
    setCalled(null)
    const answer = await own()
    return { blocks: [...said(`${name} is no longer connected. Kliv answers.`).blocks, ...answer.blocks] }
  }
  const answer = await own()
  const name = wantsCall(answer)
  if (!name) {
    return answer
  }
  if (name.toLowerCase() === KLIV) {
    return said('Kliv is here.')
  }
  // Only the user hands their screen to an agent, by typing /call.
  const agent = connectedNamed(agents, name)
  return agent
    ? said(`Type /call ${agent.name} to hand this to ${agent.name}.`)
    : notConnected(name)
}

/** They closed Kliv or stopped while an agent was still at it: its answer will come as a card. */
export function detachKlivAsks(): void {
  if (live !== null) {
    detached.add(live)
  }
}
