import { beforeEach, describe, expect, it, vi } from 'vitest'

const runs: { name: string; text: string }[] = []
let reply: () => Promise<string> = async () => 'From Max [[1,2,3,4]]'
vi.mock('../agents/run', () => ({
  runAgent: (agent: { name: string }, q: { text: string }) => {
    runs.push({ name: agent.name, text: q.text })
    return reply()
  }
}))
vi.mock('../agents/find', () => ({ sessionExists: () => true }))

const { routeAsk, klivCalled, wireKlivCall, detachKlivAsks, agentSaid } = await import('./kliv-call')
const max = { name: 'Max', kind: 'claude' as const, cwd: '/w', sessionId: 'abc' }
const gone = { name: 'Old Bot', kind: 'claude' as const, cwd: '/w', sessionId: 'zzz' }
const steps: string[] = []
const notes: { from: string }[] = []
const who: (string | null)[] = []
const sender = { send: (_ch: string, step: string) => steps.push(step) } as never
const question = (q: string) => ({ question: q, jpeg: new Uint8Array([1]), notes: 'cursor at the top', earlier: [] })
const words = (a: { blocks: { text: string }[] }) => a.blocks.map((b) => b.text).join(' ')
const own = (text: string) => async () => ({ blocks: [{ kind: 'text' as const, text, n: null, place: null }] })

beforeEach(() => {
  runs.length = 0
  wireKlivCall(
    (name) => who.push(name),
    (note) => notes.push(note),
    () => [max, gone],
    (agent) => agent.sessionId !== 'zzz'
  )
})

describe('routing a Kliv question', () => {
  it('"/call max" switches without asking anything', async () => {
    expect(words(await routeAsk(sender, question('/call max'), own('Kliv')))).toContain('Max is here')
    expect(klivCalled()).toBe('Max')
    expect(runs).toHaveLength(0)
  })

  it('with no way into its chat, a copy answers, with where they point, and the card says it was a copy', async () => {
    const answer = await routeAsk(sender, question('is the build ok?'), own('Kliv should not answer'))
    expect(runs[0].text).toContain('cursor at the top')
    expect(runs[0].text).toContain('QUESTION: is the build ok?')
    expect(words(answer)).toContain('From a copy of Max’s session')
    expect(answer.blocks.at(-1)?.place).not.toBeNull()
  })

  it('"/call kliv" gives Kliv back', async () => {
    expect(words(await routeAsk(sender, question('/call kliv'), own('x')))).toBe('Kliv is back.')
    expect(klivCalled()).toBeNull()
    expect(words(await routeAsk(sender, question('hello'), own('Kliv here')))).toBe('Kliv here')
  })

  it('an agent that is not connected is said, and Kliv stays', async () => {
    expect(words(await routeAsk(sender, question('/call bob hi'), own('x')))).toContain('No agent called “bob”')
    expect(klivCalled()).toBeNull()
  })

  it("Kliv's own AI never hands the screen over by itself: it tells them to /call", async () => {
    const a = await routeAsk(sender, question('let max answer'), own('[[call Max]]'))
    expect(runs).toHaveLength(0)
    expect(klivCalled()).toBeNull()
    expect(words(a)).toContain('/call Max')
  })

  it('an agent switched off in Settings stops answering, and Kliv takes over', async () => {
    await routeAsk(sender, question('/call max'), own('x'))
    wireKlivCall(
      (name) => who.push(name),
      (note) => notes.push(note),
      () => [gone],
      () => true
    )
    const a = await routeAsk(sender, question('still there?'), own('Kliv answers'))
    expect(runs).toHaveLength(0)
    expect(klivCalled()).toBeNull()
    expect(words(a)).toContain('Max is no longer connected')
    expect(words(a)).toContain('Kliv answers')
  })

  it('a session that ended is said, and Kliv comes back', async () => {
    const a = await routeAsk(sender, question('/call old bot what now'), own('x'))
    expect(words(a)).toContain('session has ended')
    expect(klivCalled()).toBeNull()
    expect(runs).toHaveLength(0)
  })

  it('an answer that comes after they left shows as a card', async () => {
    let finish: (text: string) => void = () => {}
    reply = () => new Promise((resolve) => (finish = resolve))
    const asked = routeAsk(sender, question('/call max slow one'), own('x'))
    await new Promise((r) => setTimeout(r, 5))
    detachKlivAsks()
    finish('Done.')
    await expect(asked).rejects.toThrow('Stopped')
    expect(notes.at(-1)).toMatchObject({ from: 'Max' })
    reply = async () => 'ok'
    await routeAsk(sender, question('/call kliv'), own('x'))
  })

  it('a failing agent is said in Kliv, not thrown', async () => {
    reply = async () => {
      throw new Error('budget reached')
    }
    expect(words(await routeAsk(sender, question('/call max try'), own('x')))).toBe('Max: budget reached')
    reply = async () => 'ok'
  })
})

describe('/call names', async () => {
  const { readCall, wantsCall } = await import('./kliv-call')
  const names = ['Max', 'Code Helper', 'Web Team', 'Web']

  it('takes the longest connected name the words start with, and the rest as the question', () => {
    expect(readCall('/call max', names)).toEqual({ name: 'Max', rest: '' })
    expect(readCall('/call code helper look at this', names)).toEqual({ name: 'Code Helper', rest: 'look at this' })
    expect(readCall('/call Web Team: is it up?', names)).toEqual({ name: 'Web Team', rest: 'is it up?' })
    expect(readCall('/call web', names)).toEqual({ name: 'Web', rest: '' })
    expect(readCall('/call kliv', names)).toEqual({ name: 'kliv', rest: '' })
  })

  it('is not a call without /call, and an unknown name is its first word', () => {
    expect(readCall('call max', names)).toBeNull()
    expect(readCall('/call nobody do this', names)).toEqual({ name: 'nobody', rest: 'do this' })
    // "Maxine" is not Max.
    expect(readCall('/call maxine', names)).toEqual({ name: 'maxine', rest: '' })
  })

  it("reads Kliv's handover", () => {
    const one = (text: string) => ({ blocks: [{ kind: 'text' as const, text, n: null, place: null }] })
    expect(wantsCall(one('[[call Code Helper]]'))).toBe('Code Helper')
    expect(wantsCall(one('[[guide]]'))).toBeNull()
    expect(wantsCall(one('Call Max for that'))).toBeNull()
  })
})

describe('/call into the real chat', () => {
  const sent: { name: string; n: number; text: string }[] = []
  const into = (state: 'sent' | 'none') => async (agent: { name: string }, ask: { n: number; text: string }) => {
    sent.push({ name: agent.name, n: ask.n, text: ask.text })
    return state
  }

  it('puts the question in the chat and shows the answer the agent sends back with kliv say', async () => {
    runs.length = 0
    wireKlivCall((name) => who.push(name), (note) => notes.push(note), () => [max], () => true, into('sent'), 1000)
    const asked = routeAsk(sender, question('/call max what now?'), own('x'))
    await new Promise((r) => setTimeout(r, 5))
    expect(sent.at(-1)?.text).toBe('what now?')
    expect(steps).toContain('Max is on it…')
    agentSaid({ ask: sent.at(-1)!.n, from: 'agent', text: 'All good [[1,2,3,4]]' })
    const answer = await asked
    expect(words(answer)).toBe('All good')
    expect(answer.blocks[0].place).not.toBeNull()
    expect(runs).toHaveLength(0)
  })

  it('a slow agent: the bar comes back, and its answer later shows as a card', async () => {
    wireKlivCall((name) => who.push(name), (note) => notes.push(note), () => [max], () => true, into('sent'), 20)
    const answer = await routeAsk(sender, question('long job'), own('x'))
    expect(words(answer)).toContain('still working')
    agentSaid({ ask: sent.at(-1)!.n, from: 'Max', text: 'Finally done' })
    expect(notes.at(-1)).toMatchObject({ from: 'Max' })
    await routeAsk(sender, question('/call kliv'), own('x'))
  })
})

describe('a bad answer never crashes Kliv', () => {
  it('an empty answer is refused, not thrown', () => {
    expect(() => agentSaid({ ask: 999, from: 'agent', text: '' })).not.toThrow()
    expect(agentSaid({ ask: 999, from: 'agent', text: '   ' })).toBe(false)
  })
})
