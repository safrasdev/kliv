// The layer itself: shake, draw, ask, answer. Left drag draws, a plain left click goes to the app under it (Kliv stays
// open), right opens and hides the bar, Return asks, Escape goes back one step and then out. While it is on it has the
// mouse; leaving keeps an answer card, and nothing else.
import {
  ShakeDetector,
  wantsGuide,
  type AskAnswer,
  type KlivApi
} from '../../../shared/kliv'
import { asksForGuide, type KlivGuideApi } from '../../../shared/kliv-guide'
import { AskAnswerView, type Where } from './ask-answer'
import { AskInk } from './ask-ink'
import { AskMotion } from './ask-motion'
import { AskSaid } from './ask-said'
import { tellHot } from './ask-hot'
import { passScrolls } from './ask-scroll'
import { GuideView } from './guide/guide-view'
import { GUIDE, colorAsked, requestOf, whereOf } from './ask-request'
import { AskTap } from './ask-tap'
import type { Point } from './ask-pen'

const LEAVE_MS = 170
/** A press that moves further than this is a drawing; less is a click. */
const DRAW_FROM = 6

export class AskLayer {
  private readonly input = document.querySelector<HTMLInputElement>('#bar input')!
  private readonly whoTag = document.querySelector<HTMLElement>('#who')!
  /** An agent's card that came while he waited for an answer. */
  private noteLater: { from: string; answer: AskAnswer } | null = null
  private readonly ink = new AskInk()
  private readonly motion = new AskMotion(() => {
    this.view.follow(this.motion)
    return this.ink.drawLive(this.motion.flow)
  })
  private readonly view = new AskAnswerView(
    () => this.cardClosed(),
    (text) => this.api.copy(text)
  )
  private readonly shake = new ShakeDetector()
  private readonly guide: GuideView
  private readonly said: AskSaid
  private readonly hot: ReturnType<typeof tellHot>
  private drag: ((x: number, y: number) => void) | null = null
  /** Pressed, not yet known: a click or a drawing. */
  private pressed: Point | null = null
  private readonly tap = new AskTap(this.view, this.ink)
  private turn = 0

  constructor(private readonly api: KlivApi & KlivGuideApi) {
    this.guide = new GuideView(api, this.ink)
    this.said = new AskSaid(api, this.view)
    api.onGuideShow((show) => void this.guide.show(show))
    api.onGuidePress(() => this.guide.press())
    api.onGuideEnd(() => this.guideEnded())
    window.addEventListener('resize', () =>
      [this.ink, this.motion, this.guide].forEach((one) => one.resize())
    )
    window.addEventListener('pointermove', (event) => this.move(event))
    window.addEventListener('pointerdown', (event) => this.down(event))
    window.addEventListener('pointerup', () => this.up())
    window.addEventListener('contextmenu', (event) => this.toggleBar(event))
    window.addEventListener('keydown', (event) => this.key(event))
    api.onStep((step) => this.motion.say(step))
    this.hot = tellHot(
      api,
      () => this.isOn,
      () =>
        // All of it while a card is dragged.
        this.drag
          ? new DOMRect(0, 0, innerWidth, innerHeight)
          : (this.guide.popupRect() ?? this.view.cardRect())
    )
    passScrolls(api, {
      isOn: () => this.isOn,
      isOnCard: (x, y) => this.view.isOnCard(x, y),
      moved: () => [this.ink, this.view].forEach((one) => one.scrolledAway())
    })
    this.input.addEventListener('input', () => this.motion.wake(0.6))
  }

  private get isOn(): boolean {
    return this.motion.isOn
  }

  start(at: Point): void {
    this.guide.end()
    this.motion.isOn = true
    this.motion.put(at)
    this.shake.rest(performance.now())
    this.hot.start()
    document.body.className = 'on'
    this.view.unhold()
    if (!this.view.hasCard) {
      this.ink.clear()
      this.view.clear()
    }
  }

  /** The answer card stays until he closes it. */
  leave(keepCard = true): void {
    if (!this.isOn) {
      return
    }
    const keep = keepCard && this.view.hasCard
    this.stopThinking()
    this.motion.isOn = false
    this.motion.isBarOpen = false
    this.motion.wake()
    this.input.blur()
    this.drag = null
    this.pressed = null
    this.tap.forget()
    this.ink.clear()
    document.body.className = keep ? 'keeping' : 'leaving'
    if (!keep) {
      this.view.clear()
      this.said.forget()
    }
    // The arrow shrinks away first.
    window.setTimeout(() => {
      if (this.isOn) {
        return
      }
      this.hot.stop()
      this.api.leave(keep, keep ? this.view.hold() : undefined)
    }, LEAVE_MS)
  }

  /** A permission is missing (main saw a passed click do nothing): say which, with a button to allow it. */
  needs(what: 'accessibility'): void {
    if (this.isOn && what === 'accessibility') {
      this.said.failed('', 'no-accessibility', whereOf(this.ink, this.motion.cursor))
    }
  }

  /** The card's own window stands at this place of the screen. */
  kept(at: Point): void {
    if (!this.isOn && this.view.hasCard) {
      this.view.heldAt(at)
      document.body.classList.replace('keeping', 'kept')
    }
  }

  /** Who answers now ("/call forge"): its name stands in the bar. Null is Kliv itself. */
  who(name: string | null): void {
    this.whoTag.textContent = name ?? ''
    this.whoTag.hidden = !name
    this.motion.wake()
  }

  /**
   * An agent's card of its own. While he uses Kliv it shows in place; else the hidden layer places it at the top right
   * and keeps it as a small card window, the way an answer card is kept when he leaves.
   */
  note({ from, answer, using }: { from: string; answer: AskAnswer; using: boolean }): void {
    if (using && this.isOn) {
      if (this.motion.mode === 'thinking') {
        this.noteLater = { from, answer }
        return
      }
      this.view.showCard(from, answer, { cursor: { ...this.motion.cursor }, drawn: null })
      this.hot.tell()
      return
    }
    const menu =
      Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--menu')) || 0
    this.view.unhold()
    this.view.showCard(from, answer, { cursor: { x: innerWidth - 24, y: menu + 24 }, drawn: null })
    document.body.className = 'keeping'
    // Measured once it has grown in, so its own window is as big as the card.
    const card = document.querySelector('#answer .card')
    void Promise.all(card?.getAnimations().map((one) => one.finished) ?? []).then(() => {
      if (!this.isOn && this.view.hasCard) {
        this.api.leave(true, this.view.hold())
      }
    })
  }

  private cardClosed(): void {
    if (!this.isOn) {
      document.body.className = ''
      this.said.forget()
      this.hot.stop()
      this.api.leave(false)
    }
  }

  private move(event: PointerEvent): void {
    const { clientX: x, clientY: y } = event
    if (!this.isOn) {
      this.drag?.(x, y)
      return
    }
    this.motion.cursor = { x, y }
    this.motion.wake()
    if (this.drag) {
      this.drag(x, y)
      return
    }
    this.tap.move(x, y)
    if (this.pressed && Math.hypot(x - this.pressed.x, y - this.pressed.y) > DRAW_FROM) {
      this.beginDrawing(this.pressed)
      this.pressed = null
    }
    for (const part of event.getCoalescedEvents()) {
      this.ink.add(part.clientX, part.clientY)
    }
    if (!this.ink.isDrawing && this.shake.feed(x, y, event.timeStamp)) {
      this.leave()
    }
  }

  private down(event: PointerEvent): void {
    if (event.button !== 0 || event.ctrlKey) {
      return
    }
    const { clientX: x, clientY: y, target } = event
    const isTag = target instanceof Element && target.closest('.tag')
    if (this.isOn && (this.view.isOnCard(x, y) || isTag)) {
      this.drag = this.view.grab(target, x, y)
      this.hot.tell()
      return
    }
    if (!this.isOn) {
      return
    }
    event.preventDefault()
    if (this.tap.down(x, y)) {
      return
    }
    this.pressed = { x, y }
  }

  private beginDrawing(at: Point): void {
    // A new drawing after an answer is a new question.
    if (!this.view.isEmpty) {
      this.ink.clear()
      this.view.clearTag()
    }
    this.ink.begin(at.x, at.y)
    this.motion.wake()
  }

  private up(): void {
    this.drag = null
    const click = this.pressed
    this.pressed = null
    if (click && this.isOn) {
      this.api.click(click.x, click.y)
    } else if (!this.tap.up()) {
      this.ink.end(this.motion.flow)
    }
    this.motion.wake()
  }

  private toggleBar(event: Event): void {
    event.preventDefault()
    if (!this.isOn) {
      return
    }
    if (this.motion.mode === 'thinking') {
      this.stopThinking()
      return
    }
    this.motion.isBarOpen = !this.motion.isBarOpen
    if (this.motion.isBarOpen) {
      this.view.clearTag()
      this.api.warm()
      this.input.focus({ preventScroll: true })
    } else {
      this.input.blur()
    }
    this.motion.wake(1.6)
  }

  private key(event: KeyboardEvent): void {
    if (!this.isOn || event.isComposing) {
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      void this.send()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      this.back()
    }
  }

  private back(): void {
    const isClear = !this.ink.hasStrokes && this.view.isEmpty && !this.motion.isBarOpen
    if (isClear) {
      this.leave()
      return
    }
    this.stopThinking()
    this.motion.isBarOpen = false
    this.input.blur()
    this.ink.clear()
    this.view.clear()
    this.motion.wake()
  }

  private stopThinking(): void {
    this.turn += 1
    if (this.motion.mode === 'thinking') {
      this.api.stop()
      this.think(false)
    }
  }

  private think(on: boolean): void {
    this.motion.mode = on ? 'thinking' : 'bar'
    this.motion.say('')
    this.motion.isBarOpen = on
    document.body.classList.toggle('thinking', on)
    this.motion.wake(1.6)
    const later = on ? null : this.noteLater
    if (later) {
      this.noteLater = null
      // After his answer shows.
      window.setTimeout(() => this.note({ ...later, using: true }), 2500)
    }
  }

  private async send(): Promise<void> {
    const question = this.input.value.trim()
    if (!question || this.motion.mode === 'thinking' || !this.motion.isBarOpen) {
      return
    }
    this.turn += 1
    const { turn } = this
    this.input.value = ''
    this.input.blur()
    const { earlier } = this.said
    const where = whereOf(this.ink, this.motion.cursor)
    this.think(true)
    const picture = await this.api.shot()
    if (turn !== this.turn) {
      return
    }
    if ('error' in picture) {
      this.think(false)
      this.failed(question, picture.error, where)
      return
    }
    const color = colorAsked(question, picture, this.ink, where.cursor)
    if (color) {
      this.think(false)
      this.said.color(question, color)
      return
    }
    let answer: Awaited<ReturnType<KlivApi['ask']>>
    try {
      const request = await requestOf(question, picture, this.ink, where.cursor, earlier)
      if (turn !== this.turn) {
        return
      }
      answer = asksForGuide(question) ? GUIDE : await this.api.ask(request)
      if (!('error' in answer) && wantsGuide(answer) && turn === this.turn) {
        this.startGuide(request)
        return
      }
    } catch (error) {
      answer = { error: error instanceof Error ? error.message : 'It could not answer' }
    }
    if (turn !== this.turn) {
      return
    }
    this.think(false)
    if ('error' in answer) {
      this.failed(question, answer.error, where)
    } else {
      this.said.answer(question, answer, picture, where, { ...this.motion.cursor })
    }
  }

  /** Kliv's own cursor takes over; the mouse and the screen are the user's again. */
  private startGuide(request: Parameters<KlivGuideApi['guide']>[0]): void {
    this.think(false)
    this.motion.isOn = false
    this.motion.wake()
    this.ink.clear()
    this.view.clear()
    document.body.className = 'leaving guide'
    this.guide.begin({ ...this.motion.cursor })
    this.api.guide(request)
  }

  private guideEnded(): void {
    this.guide.end()
    this.hot.stop()
    this.said.forget()
  }

  private failed(question: string, error: string, where: Where): void {
    // Nothing typed is lost.
    this.input.value ||= question
    this.said.failed(question, error, where)
  }
}
