// One live guide: the AI plans and works, Kliv plays the steps and takes the answers. Shaking the mouse ends it.
// Who drives it is the host's choice (guide-ai.ts: Kliv's own AI, guide-agent.ts: an agent called into Kliv): the
// session, its tools and the screen are the same for both.
import type { BrowserWindow, Display } from 'electron'
import type { AskQuestion } from '../../../shared/kliv'
import { saysOkay, type GuideReply } from '../../../shared/kliv-guide'
import { frontWindow } from '../kliv-screen'
import type { GuideAi, GuideDriver, GuidePart } from './guide-ai'
import type { ToolResult } from './guide-mcp'
import { GuideStage, hiddenIn } from './guide-stage'
import { GuideScreen, type Found } from './guide-window'
import { firstParts } from './guide-first'
import { logged } from './guide-log'
import { blocksOf, GuideWork, markOf } from './guide-work'

const AWAY_MS = 20 * 60_000
/** A step without an okay stays long enough to read. */
const READ_MS = 1400
const READ_LETTER_MS = 38

type Args = Record<string, unknown>
type Host = {
  layer: BrowserWindow
  layerId: number
  display: Display
  focus: () => void
  release: () => void
  ended: () => void
  driver: GuideDriver
}

export class GuideSession {
  private readonly stage: GuideStage
  private work: GuideWork | null = null
  private ai: GuideAi | null = null
  private steps: Args[] = []
  private at = 0
  private isOver = false
  private isAsking = false
  /** Steps are on: only more steps may come, nothing else moves the screen. */
  private isPlaying = false
  private moreSteps: (() => void) | null = null
  private ended: Promise<string> = Promise.resolve('')
  private isThinking = false
  private turnDone: ((text: string) => void) | null = null

  constructor(private readonly host: Host) {
    const hidden = hiddenIn(host.layerId, () => this.work?.screen.window ?? null)
    this.stage = new GuideStage(host, hidden)
  }

  get cursor(): GuideStage {
    return this.stage
  }

  end(): void {
    if (this.isOver) {
      return
    }
    this.isOver = true
    this.work?.stop()
    this.ai?.close()
    this.turnDone?.('')
    this.stage.end()
    this.host.ended()
  }

  async start(question: AskQuestion): Promise<void> {
    await this.stage.show({ mode: 'work', blocks: blocksOf('Looking') })
    const [front, ai] = await Promise.all([
      frontWindow(this.host.layerId),
      this.host.driver((name, args) => this.tool(name, args), {
        turn: (text) => this.turnDone?.(text),
        gone: (why) => void this.broke(why)
      })
    ])
    if (this.isOver) {
      ai.close()
      return
    }
    this.ai = ai
    const screen = new GuideScreen(front ? `pid:${front.pid}` : 'Finder', front?.windowId ?? null)
    this.work = new GuideWork(screen, this.stage, this.host.layerId)
    const seen = await screen.look().catch(() => null)
    this.work.knows(seen?.window ?? null)
    this.stage.follow(() => this.work?.screen.window ?? null)
    for (const said of [...question.earlier.map((turn) => turn.question), question.question]) {
      this.work.heard.add(said)
    }
    await this.turn(firstParts(question, front?.app ?? null, seen?.window ?? null))
  }

  /** One turn of the AI, and whatever it left to do: steps to play, an answer to wait for, or words to show. */
  private async turn(parts: GuidePart[], isDoubt = false): Promise<void> {
    if (this.isOver || !this.ai) {
      return
    }
    this.isAsking = false
    this.isThinking = true
    this.ended = new Promise<string>((resolve) => {
      this.turnDone = (text) => {
        this.isThinking = false
        resolve(text)
      }
    })
    this.ai.send(parts)
    // A lesson starts with its first steps, while the rest is still being planned.
    const text = isDoubt ? await this.ended : await Promise.race([this.ended, this.newSteps()])
    if (this.isOver) {
      return
    }
    if (this.isAsking) {
      await this.answer(await this.stage.next(AWAY_MS))
      return
    }
    const isLesson = this.at < this.steps.length
    if (text && (isDoubt || !isLesson)) {
      await this.stage.show({
        mode: 'wait',
        blocks: blocksOf(text),
        okay: isLesson ? 'Go on' : 'Done',
        hint: isLesson ? 'Ask a doubt' : 'Say more'
      })
      const reply = await this.stage.next(AWAY_MS)
      if (!this.goesOn(reply)) {
        await this.answer(reply)
        return
      }
    }
    if (isLesson) {
      await this.play()
    } else {
      this.end()
    }
  }

  /** Null as soon as there is another step to play. */
  private newSteps(): Promise<null> {
    return new Promise((resolve) => {
      this.moreSteps = () => resolve(null)
    })
  }

  private goesOn(reply: GuideReply | null): boolean {
    return reply?.kind === 'okay' || (reply?.kind === 'text' && saysOkay(reply.text))
  }

  /** What he wrote goes to the AI, with where he is. */
  private async answer(reply: GuideReply | null): Promise<void> {
    if (this.isOver) {
      return
    }
    if (reply === null || reply.kind === 'stop') {
      this.end()
      return
    }
    const said = reply.kind === 'text' ? reply.text : reply.kind === 'okay' ? 'Yes.' : 'No.'
    this.work?.heard.add(said)
    const step = this.steps[this.at - 1]
    const where =
      step && this.at > 0 && this.steps.length > 0
        ? `(He is on step ${this.at} of ${this.steps.length}: "${String(step.say)}")\n`
        : ''
    this.isPlaying = false
    await this.stage.show({ mode: 'work', blocks: blocksOf('Thinking') })
    // The rest of the plan first; two turns at once do not go.
    await this.ended
    await this.turn([{ type: 'text', text: `${where}THEY SAY: ${said}` }], where !== '')
  }

  private async play(): Promise<void> {
    this.isPlaying = true
    while (!this.isOver) {
      if (this.at >= this.steps.length) {
        if (!this.isThinking) {
          break
        }
        await this.stage.show({ mode: 'work', blocks: blocksOf('Planning') })
        await Promise.race([this.ended, this.newSteps()])
        continue
      }
      const step = this.steps[this.at]
      this.at += 1
      const problem = await this.playStep(step)
      if (this.isOver) {
        return
      }
      if (problem) {
        // The screen is not what the plan thought: the AI looks and goes on from here.
        this.at -= 1
        this.isPlaying = false
        await this.stage.show({ mode: 'work', blocks: blocksOf('Looking') })
        await this.ended
        await this.turn([
          {
            type: 'text',
            text: `Step ${this.at + 1} ("${String(step.say)}") could not be shown: ${problem} Look, then call steps with replace for what is left.`
          }
        ])
        return
      }
      if (step.wait === false && this.at < this.steps.length) {
        const letters = String(step.say ?? '').length
        const reply = await this.stage.next(READ_MS + letters * READ_LETTER_MS)
        if (reply && !this.goesOn(reply)) {
          await this.answer(reply)
          return
        }
        continue
      }
      const reply = await this.stage.next(AWAY_MS)
      if (!this.goesOn(reply)) {
        await this.answer(reply)
        return
      }
    }
    if (!this.isOver) {
      this.steps = []
      this.at = 0
      this.isPlaying = false
      await this.stage.show({
        mode: 'wait',
        blocks: blocksOf('That was all. Anything you want to go over again?'),
        okay: 'Done',
        hint: 'Ask anything'
      })
      const reply = await this.stage.next(AWAY_MS)
      if (this.goesOn(reply)) {
        this.end()
      } else {
        await this.answer(reply)
      }
    }
  }

  /** Returns what went wrong, or null. */
  private async playStep(step: Args): Promise<string | null> {
    const work = this.work
    if (!work) {
      return 'no window'
    }
    let found: Found | null
    try {
      for (const action of Array.isArray(step.first) ? (step.first as Args[]) : []) {
        await work.act(action)
      }
      found = await work.find(step)
    } catch (error) {
      return error instanceof Error ? error.message : 'it did not work'
    }
    const isLast = this.at === this.steps.length
    const waits = step.wait !== false || isLast
    await this.stage.show({
      mode: waits ? 'wait' : 'say',
      blocks: blocksOf(String(step.say ?? '')),
      rect: found?.rect ?? null,
      mark: found ? markOf(step.mark) : 'point',
      step: this.isThinking
        ? `${this.at}`
        : this.steps.length > 1
          ? `${this.at} of ${this.steps.length}`
          : null,
      okay: 'Understood',
      hint: 'Ask a doubt'
    })
    return null
  }

  private async tool(name: string, args: Args): Promise<ToolResult> {
    const work = this.work
    if (!work || this.isOver) {
      return { text: 'The guide is over.', isError: true }
    }
    if (this.isPlaying && name !== 'steps') {
      return { text: 'The lesson is on. Only call steps now, or end your turn.', isError: true }
    }
    switch (name) {
      case 'look':
        await this.stage.show({ mode: 'work', blocks: blocksOf('Looking') })
        return logged(work, name, args, () => work.look(args))
      case 'say':
      case 'ask': {
        const isAsk = name === 'ask'
        const found = await work.find(args).catch(() => null)
        await this.stage.show({
          mode: isAsk ? 'wait' : 'say',
          blocks: blocksOf(String(args.say ?? args.question ?? '')),
          rect: found?.rect ?? null,
          mark: found ? markOf(args.mark) : 'point',
          okay: isAsk ? 'Send' : 'Got it',
          hint: 'Type your answer'
        })
        this.isAsking ||= isAsk
        return { text: isAsk ? 'Asked. End your turn now; their answer comes next.' : 'Said.' }
      }
      case 'steps':
        return this.takeSteps(args)
      default:
        return logged(work, name, args, () => work.tool(name, args))
    }
  }

  private takeSteps(args: Args): ToolResult {
    const steps = (Array.isArray(args.steps) ? args.steps : []).filter(
      (step): step is Args => typeof step === 'object' && step !== null && 'say' in step
    )
    if (steps.length === 0) {
      return { text: 'No steps.', isError: true }
    }
    this.steps = [...(args.replace === true ? this.steps.slice(0, this.at) : this.steps), ...steps]
    this.moreSteps?.()
    this.moreSteps = null
    return {
      text: `${steps.length} steps taken, Kliv plays them. Call steps for the rest of the plan, or end your turn without any text.`
    }
  }

  private async broke(why: string): Promise<void> {
    if (this.isOver) {
      return
    }
    await this.stage.show({ mode: 'wait', blocks: blocksOf(why), okay: 'Close', hint: '' })
    await this.stage.next(AWAY_MS)
    this.end()
  }
}
