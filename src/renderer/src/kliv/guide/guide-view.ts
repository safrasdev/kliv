// The live guide on the layer: Kliv's cursor goes to a thing, marks it, and talks in the popup joined to it.
import type { GuideShow, KlivGuideApi } from '../../../../shared/kliv-guide'
import type { AskInk } from '../ask-ink'
import type { Point } from '../ask-pen'
import { wordsOf } from '../ask-words'
import { GuideMotion } from './guide-motion'
import { markPath, restPoint } from './guide-path'

const CLOSE_MS = 110
/** How long the note says where Kliv is before it becomes a dot. */
const SAID_MS = 2600
/** The drop's fall, before its words open. */
const LAND_MS = 560

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export class GuideView {
  private readonly popup = document.querySelector<HTMLElement>('#say')!
  private readonly words = document.querySelector<HTMLElement>('#say .said')!
  private readonly step = document.querySelector<HTMLElement>('#say .step-of')!
  private readonly input = document.querySelector<HTMLInputElement>('#say input')!
  private readonly okay = document.querySelector<HTMLButtonElement>('#say .okay')!
  private readonly no = document.querySelector<HTMLButtonElement>('#say .no')!
  private readonly motion: GuideMotion
  private readonly away = document.querySelector<HTMLElement>('#away')!
  private drawing: Point[] | null = null
  private current: GuideShow | null = null
  private turn = 0
  private isOver = false
  private wasWaiting = false
  private saidTimer = 0

  constructor(
    private readonly api: KlivGuideApi,
    private readonly ink: AskInk
  ) {
    this.motion = new GuideMotion((cursor, flow) => this.draw(cursor, flow))
    this.okay.addEventListener('click', () => this.answer())
    this.no.addEventListener('click', () => this.reply({ kind: 'no' }))
    document
      .querySelector('#say .stop')
      ?.addEventListener('click', () => this.api.guideReply({ kind: 'stop' }))
    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        this.answer()
      }
    })
    this.input.addEventListener('input', () => this.label())
    // Kliv's window is under another one: it steps away and this note says where it is.
    api.onGuideAway?.(({ isAway, isWaiting, app }) => {
      const wasAway = document.body.classList.contains('guide-away')
      document.body.classList.toggle('guide-away', isAway)
      this.away.dataset.waiting = String(isWaiting)
      this.away.querySelector('span')!.textContent = isWaiting
        ? `Kliv is waiting in ${app}`
        : `Kliv is working in ${app}`
      // It drips out when he leaves, and says it again when Kliv starts waiting for him.
      if (isAway && (!wasAway || (isWaiting && !this.wasWaiting))) {
        this.say(!wasAway)
      }
      this.wasWaiting = isWaiting
    })
    api.onHeld?.((isIn) => {
      if (document.body.classList.contains('guide-away')) {
        window.clearTimeout(this.saidTimer)
        this.away.classList.toggle('said', isIn)
      }
    })
    this.away.addEventListener('click', () => this.api.guideFront?.())
  }

  /** The note opens to say where Kliv is, then shrinks to a dot. */
  private say(isNew: boolean): void {
    if (isNew) {
      // The drop again, from the start.
      this.away.classList.remove('drop')
      void this.away.offsetWidth
      this.away.classList.add('drop')
    }
    window.clearTimeout(this.saidTimer)
    // A new drop lands as a dot first; then the words open out of it.
    this.saidTimer = window.setTimeout(
      () => {
        this.away.classList.add('said')
        this.saidTimer = window.setTimeout(() => this.away.classList.remove('said'), SAID_MS)
      },
      isNew ? LAND_MS : 0
    )
  }

  get isOn(): boolean {
    return this.motion.isOn
  }

  /** The cursor is his no more; the guide's own starts where it was. */
  begin(at: Point): void {
    this.isOver = false
    this.motion.put(at)
    this.motion.isOn = true
    this.motion.isOpen = false
  }

  end(): void {
    document.body.classList.remove('guide-away')
    this.away.classList.remove('said', 'drop')
    this.turn += 1
    this.isOver = true
    this.current = null
    this.drawing = null
    this.motion.isOn = false
    this.motion.isOpen = false
    this.motion.isBusy = false
    this.input.value = ''
    this.input.blur()
    this.ink.clear()
    this.motion.wake()
  }

  resize(): void {
    this.motion.resize()
  }

  popupRect(): DOMRect | null {
    if (document.body.classList.contains('guide-away')) {
      return this.motion.isOn ? this.away.getBoundingClientRect() : null
    }
    return this.motion.isOn && this.motion.isOpen ? this.popup.getBoundingClientRect() : null
  }

  press(): void {
    this.motion.press()
  }

  async show(show: GuideShow): Promise<void> {
    if (this.isOver) {
      return
    }
    this.turn += 1
    const { turn } = this
    const isSame = this.current?.mode === 'work' && show.mode === 'work' && !show.rect
    this.motion.isBusy = show.mode === 'work'
    if (!isSame) {
      this.motion.isOpen = false
      this.motion.wake()
      if (show.rect || show.mode !== 'work') {
        this.drawing = null
        this.ink.clear()
      }
      await wait(CLOSE_MS)
    }
    if (turn !== this.turn) {
      return
    }
    this.fill(show)
    const path = show.rect ? markPath(show.mark, show.rect) : []
    if (show.rect) {
      this.motion.keepFree = show.rect
      await this.motion.go(path[0] ?? restPoint(show.mark, show.rect))
    }
    if (turn !== this.turn) {
      return
    }
    if (show.blocks.length > 0) {
      this.motion.isOpen = true
      this.motion.wake()
    }
    if (path.length > 1 && show.rect) {
      this.drawing = [...path]
      this.ink.begin(path[0].x, path[0].y)
      await this.motion.follow(path, Math.min(0.9, 0.35 + show.rect.width / 1400))
      if (turn !== this.turn) {
        return
      }
      this.drawing = null
      this.ink.endPath(path, show.mark !== 'underline')
      await this.motion.go(restPoint(show.mark, show.rect))
    }
    if (turn === this.turn) {
      this.api.guideDone(show.id)
      if (show.mode === 'wait' && show.hint) {
        this.input.focus({ preventScroll: true })
      }
    }
  }

  /** Everything the popup says, and its size before it opens. */
  private fill(show: GuideShow): void {
    this.current = show
    const { box } = wordsOf(show.blocks)
    this.words.replaceChildren(box)
    this.popup.dataset.mode = show.mode
    this.popup.classList.toggle('talks', show.mode === 'wait' && show.hint !== '')
    this.step.textContent = show.step ?? ''
    this.input.value = ''
    this.input.placeholder = show.hint
    this.label()
  }

  private label(): void {
    const isTyped = this.input.value.trim() !== ''
    this.okay.textContent = isTyped ? 'Send' : (this.current?.okay ?? '')
    this.motion.size = { width: this.popup.offsetWidth, height: this.popup.offsetHeight }
    this.motion.wake(0.6)
  }

  private answer(): void {
    const text = this.input.value.trim()
    if (text) {
      this.reply({ kind: 'text', text })
    } else if (this.current?.okay !== 'Send') {
      // "Send" alone is a question he has to answer.
      this.reply({ kind: 'okay' })
    }
  }

  private reply(reply: Parameters<KlivGuideApi['guideReply']>[0]): void {
    this.input.value = ''
    this.label()
    this.api.guideReply(reply)
  }

  private draw(cursor: Point, flow: number): boolean {
    if (this.drawing) {
      this.ink.addExact(cursor.x, cursor.y)
    }
    return this.ink.drawLive(flow)
  }
}
