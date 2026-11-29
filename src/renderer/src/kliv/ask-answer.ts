// The answer on the screen: a small tag, or a card with the AI's own words, and the marks on the real things.
import { askAnswerWords, type AskAnswer, type AskBox } from '../../../shared/kliv'
import { drawLines, liftLine, type Line } from './ask-lines'
import { BAR_REACH, type AskMotion } from './ask-motion'
import { clamp, placeCard } from './ask-place'
import type { Point, Rect } from './ask-pen'
import { wordsOf } from './ask-words'

export type Where = { cursor: Point; drawn: Rect | null }

const SVG = 'http://www.w3.org/2000/svg'
const CROSS = 'M1.5 1.5l9 9m0-9l-9 9'
const COPY = 'M4 4.5h6.5v6.5h-6.5zM1.5 8v-6.5h6.5'

export class AskAnswerView {
  private readonly answer = document.querySelector<HTMLElement>('#answer')!
  private readonly pins = document.querySelector<HTMLElement>('#pins')!
  private readonly ring = document.querySelector<HTMLElement>('#ring')!
  private readonly lines = document.querySelector<SVGSVGElement>('#lines')!
  private card: HTMLElement | null = null
  /** Where the card stood on the screen while it is in its own window. */
  private held: { left: string; top: string } | null = null
  private tie: (() => void) | null = null
  /** A tag that points at nothing hangs on the cursor. */
  private hanging: { tag: HTMLElement; width: number; height: number } | null = null

  constructor(
    private readonly onClose: () => void,
    private readonly onCopy: (text: string) => void
  ) {}

  get hasCard(): boolean {
    return this.card !== null
  }

  get isEmpty(): boolean {
    return this.answer.childElementCount === 0
  }

  clear(): void {
    this.card = null
    this.held = null
    this.hanging = null
    this.answer.replaceChildren()
    this.scrolledAway()
  }

  /** How wide the tag on the cursor is; 0 when there is none. */
  get hangs(): number {
    return this.hanging?.width ?? 0
  }

  follow(motion: AskMotion): void {
    motion.reach = this.hanging ? this.hanging.width + 44 : BAR_REACH
    if (!this.hanging) {
      return
    }
    const { tag, width, height } = this.hanging
    const { x, y, sideX, sideY } = motion.tail
    const left = clamp(x + sideX * (28 + width / 2) - width / 2, 12, innerWidth - width - 12)
    const top = clamp(y + sideY * 44 - height / 2, 12, innerHeight - height - 12)
    tag.style.translate = `${left}px ${top}px`
  }

  /** It is never under the cursor, so a click anywhere copies it. */
  copyTag(): void {
    this.hanging?.tag.click()
  }

  clearTag(): void {
    if (!this.card && !this.isEmpty) {
      this.clear()
    }
  }

  /** The card goes to a small window of its own: it keeps the size it has now. Returns where it is. */
  hold(): AskBox | undefined {
    const rect = this.card?.getBoundingClientRect()
    if (!this.card || !rect) {
      return undefined
    }
    this.held = { left: this.card.style.left, top: this.card.style.top }
    this.card.style.maxHeight = `${Math.ceil(rect.height)}px`
    return [rect.x, rect.y, rect.width, rect.height]
  }

  /** Its window stands at this place of the screen. */
  heldAt(at: { x: number; y: number }): void {
    if (this.card && this.held) {
      this.card.style.left = `${Number.parseFloat(this.held.left) - at.x}px`
      this.card.style.top = `${Number.parseFloat(this.held.top) - at.y}px`
    }
  }

  unhold(): void {
    if (this.card && this.held) {
      Object.assign(this.card.style, this.held, { maxHeight: '' })
    }
    this.held = null
  }

  /** What was pointed at is somewhere else now. */
  scrolledAway(): void {
    this.tie = null
    this.pins.replaceChildren()
    this.lines.replaceChildren()
    this.lines.setAttribute('class', '')
    this.ring.classList.remove('on')
  }

  cardRect(): DOMRect | null {
    return this.card?.getBoundingClientRect() ?? null
  }

  isOnCard(x: number, y: number): boolean {
    const rect = this.cardRect()
    return rect ? x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom : false
  }

  private toScreen([x, y, w, h]: AskBox): Rect {
    const { innerWidth, innerHeight } = window
    return {
      x: (x / 1000) * innerWidth,
      y: (y / 1000) * innerHeight,
      width: (w / 1000) * innerWidth,
      height: (h / 1000) * innerHeight
    }
  }

  private ringOn(rect: Rect): void {
    Object.assign(this.ring.style, {
      left: `${rect.x - 7}px`,
      top: `${rect.y - 7}px`,
      width: `${rect.width + 14}px`,
      height: `${rect.height + 14}px`,
      borderRadius: `${Math.min(26, rect.height / 2 + 7)}px`
    })
    this.ring.classList.add('on')
  }

  /** A few words, with a ring around the thing when there is one. */
  showTag(
    text: string,
    options: { color?: string; place?: AskBox | null; onClick?: () => void } = {}
  ): void {
    this.clear()
    const tag = document.createElement('button')
    tag.type = 'button'
    tag.className = `tag${options.color ? ' color' : ''}${text.length > 28 ? ' small' : ''}`
    if (options.color) {
      const dot = document.createElement('u')
      dot.style.background = options.color
      tag.append(dot)
    }
    const words = document.createElement('span')
    words.textContent = text
    tag.append(words)
    tag.addEventListener('click', () => {
      options.onClick?.()
      words.textContent = options.onClick ? 'Copied' : text
    })
    this.answer.append(tag)
    const { offsetWidth: width, offsetHeight: height } = tag
    if (!options.place) {
      tag.classList.add('hangs')
      this.hanging = { tag, width, height }
    } else {
      const place = this.toScreen(options.place)
      const isOut = place.x + place.width + 70 + width > window.innerWidth - 12
      const beside = isOut ? place.x - 70 - width : place.x + place.width + 70
      const x = clamp(beside, 12, window.innerWidth - width - 12)
      const y = clamp(place.y + place.height + 26, 34, window.innerHeight - height - 12)
      tag.style.translate = `${x}px ${y}px`
      this.ringOn(place)
      const isLeft = x + width / 2 < place.x + place.width / 2
      const from = {
        x: isLeft ? place.x - 9 : place.x + place.width + 9,
        y: place.y + place.height / 2
      }
      drawLines(this.lines, [{ from, to: { x: isLeft ? x + width : x, y: y + height / 2 } }])
      this.lines.classList.remove('far')
    }
  }

  showCard(
    question: string,
    answer: AskAnswer,
    where: Where,
    act?: { label: string; run: () => void }
  ): void {
    this.clear()
    const card = document.createElement('section')
    card.className = 'card'
    card.setAttribute('aria-live', 'polite')
    const asked = document.createElement('p')
    asked.textContent = question
    const { box, rows } = wordsOf(answer.blocks)
    const copy = this.button('copy', 'Copy', COPY, () => {
      this.onCopy(askAnswerWords(answer))
      copy.classList.add('done')
    })
    const close = this.button('close', 'Close', CROSS, () => {
      this.clear()
      this.onClose()
    })
    card.append(copy, close, asked, box)
    card.classList.toggle('long', askAnswerWords(answer).length > 420)
    const marks = answer.blocks.flatMap((block, i) =>
      block.place ? [{ row: rows[i], rect: this.toScreen(block.place) }] : []
    )
    if (act) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'act'
      button.textContent = act.label
      button.addEventListener('click', act.run)
      card.append(button)
    }
    this.answer.append(card)
    this.card = card
    const size = { width: card.offsetWidth, height: card.offsetHeight }
    const free = [...marks.map((mark) => mark.rect), ...(where.drawn ? [where.drawn] : [])]
    const at = placeCard(size, where.cursor, { width: innerWidth, height: innerHeight }, free)
    card.style.left = `${at.x}px`
    card.style.top = `${at.y}px`
    card.style.transformOrigin = `${where.cursor.x - at.x}px ${where.cursor.y - at.y}px`
    if (marks.length > 0) {
      this.mark(card, marks)
    }
  }

  private button(name: string, label: string, path: string, run: () => void): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `round ${name}`
    button.setAttribute('aria-label', label)
    const icon = document.createElementNS(SVG, 'svg')
    icon.setAttribute('width', '12')
    icon.setAttribute('height', '12')
    const line = document.createElementNS(SVG, 'path')
    line.setAttribute('d', path)
    icon.append(line)
    button.append(icon)
    button.addEventListener('click', run)
    return button
  }

  private mark(card: HTMLElement, marks: { row: HTMLElement; rect: Rect }[]): void {
    const middle = card.offsetLeft + card.offsetWidth / 2
    const isOne = marks.length === 1
    const pins = marks.map(({ row, rect }, n) => {
      const pin = document.createElement('div')
      pin.className = 'pin'
      pin.textContent = row.querySelector('i')?.textContent ?? ''
      const isRight = middle > rect.x + rect.width / 2
      const edge = isOne ? 9 : 0
      const point = {
        x: isRight ? rect.x + rect.width + edge : rect.x - edge,
        y: rect.y + rect.height / 2
      }
      pin.style.left = `${point.x}px`
      pin.style.top = `${point.y}px`
      pin.style.animationDelay = `${n * 0.12}s`
      if (isOne) {
        this.ringOn(rect)
      } else {
        this.pins.append(pin)
      }
      return { pin, point }
    })
    this.tie = () => {
      const left = card.offsetLeft
      const right = left + card.offsetWidth
      const lines = marks.map(({ row }, n): Line => {
        const { point } = pins[n]
        const y = card.offsetTop + row.offsetTop - card.scrollTop + row.offsetHeight / 2
        const top = card.offsetTop + 24
        const low = card.offsetTop + card.offsetHeight - 24
        return {
          from: point,
          to: { x: (left + right) / 2 > point.x ? left : right, y: clamp(y, top, low) },
          isHidden: point.x > left - 22 && point.x < right + 22
        }
      })
      drawLines(this.lines, lines)
    }
    this.tie()
    card.addEventListener('scroll', () => this.tie?.())
    if (isOne) {
      this.lines.classList.remove('far')
      return
    }
    marks.forEach(({ row, rect }, n) => {
      row.dataset.mark = ''
      const lift = (on: boolean): void => {
        pins.forEach((one, m) => one.pin.classList.toggle('on', on && m === n))
        liftLine(this.lines, on ? n : null)
        if (on) {
          this.ringOn(rect)
        } else {
          this.ring.classList.remove('on')
        }
      }
      row.addEventListener('mouseenter', () => lift(true))
      row.addEventListener('mouseleave', () => lift(false))
    })
  }

  /** Dragging the card by anything that is not a button; null when it was not the card. */
  grab(target: EventTarget | null, x: number, y: number): ((x: number, y: number) => void) | null {
    const card = this.card
    if (
      !card ||
      !(target instanceof Element) ||
      !card.contains(target) ||
      target.closest('button')
    ) {
      return null
    }
    const [dx, dy] = [x - card.offsetLeft, y - card.offsetTop]
    return (nowX, nowY) => {
      card.style.left = `${clamp(nowX - dx, 8, window.innerWidth - card.offsetWidth - 8)}px`
      card.style.top = `${clamp(nowY - dy, 30, window.innerHeight - card.offsetHeight - 8)}px`
      this.tie?.()
    }
  }
}
