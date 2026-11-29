// Kliv: what the screen layer and Kliv's main process say to each other, how a shake
// is told from a normal move, and how the AI's answer is read. Nothing here touches the Mac.

/** A box or point in thousandths of the picture: [x, y, width, height]. */
export type AskBox = [number, number, number, number]

/** One piece of a free answer. Its text may hold "[[colour x,y]]": the code is read from the screen there. */
export type AskBlock = {
  kind: 'text' | 'head' | 'bullet' | 'step' | 'code'
  text: string
  /** The number of a step. */
  n: number | null
  place: AskBox | null
}
export type AskAnswer = { blocks: AskBlock[] }

export type AskPicture = { width: number; height: number; pixels: Uint8Array }
/** "no-permission" opens the Mac's Screen Recording page; anything else is shown as it is. */
export type AskFailure = { error: string }
export type AskQuestion = {
  question: string
  jpeg: Uint8Array
  /** Where the cursor is and what is drawn, in words. */
  notes: string
  earlier: { question: string; answer: string }[]
}

export function isAskQuestion(value: unknown): value is AskQuestion {
  const one = value as AskQuestion | null
  return (
    typeof one === 'object' &&
    one !== null &&
    typeof one.question === 'string' &&
    one.question.length > 0 &&
    one.question.length <= 2000 &&
    typeof one.notes === 'string' &&
    one.jpeg instanceof Uint8Array &&
    Array.isArray(one.earlier)
  )
}

export type KlivApi = {
  /** The page listens now; before that the layer is never shown. */
  ready: () => void
  shot: () => Promise<AskPicture | AskFailure>
  ask: (question: AskQuestion) => Promise<AskAnswer | AskFailure>
  /** The bar is open: get the AI ready, so the answer comes sooner. */
  warm: () => void
  stop: () => void
  /** He left. With keep, the answer card stays in a window of its own; card is where it is, [x, y, width, height]. */
  leave: (keep: boolean, card?: AskBox) => void
  /** The kept card has a window of its own now, standing this far into the screen. */
  onKept: (listener: (at: { x: number; y: number }) => void) => void
  /** What he can click while the rest of the screen is his: [x, y, width, height]. */
  hot: (rect: AskBox | null) => void
  copy: (text: string) => void
  /** A plain click (no drawing): it goes to the app under the layer, and Kliv stays open. */
  click: (x: number, y: number) => void
  /** He scrolls: what is under the layer moves. */
  scroll: (x: number, y: number, dx: number, dy: number) => void
  /** Opens the Mac's page for that permission (Screen Recording when not said). */
  openPermission: (page?: 'screen' | 'accessibility') => void
  /** Main found a permission missing while Kliv is open (e.g. a passed click did nothing). */
  onNeeds?: (listener: (what: 'accessibility') => void) => void
  openLink: (url: string) => void
  /** What it is doing while he waits, e.g. searching. */
  onStep: (listener: (step: string) => void) => void
  /** `top`: where the menu bar ends. */
  onStart: (listener: (at: { x: number; y: number; top?: number }) => void) => void
  /** Another app came forward: let go of the mouse. */
  onOff: (listener: () => void) => void
  /** Who answers in Kliv now; null is Kliv itself (src/main/kliv/kliv-call.ts: "/call max"). */
  onWho?: (listener: (name: string | null) => void) => void
  /** An agent's card of its own: in place while he uses Kliv (`using`), else kept in the corner of the screen. */
  onNote?: (listener: (note: { from: string; answer: AskAnswer; using: boolean }) => void) => void
}

const SHAKE_MS = 750
const SHAKE_LEG = 90
const SHAKE_LEGS = 5
/** A shake that goes on after it was seen is still the same one. */
const SHAKE_REST_MS = 450

/** Five long, quick, sideways strokes one after the other. Returns true once per shake. */
export class ShakeDetector {
  private legs: { sign: number; dx: number; dy: number; at: number }[] = []
  private last: { x: number; y: number } | null = null
  private restsFrom: number | null = null
  private isResting = false

  reset(): void {
    this.legs = []
    this.last = null
  }

  /** Something was just opened or closed by a shake: a shake that goes on is not a new one. */
  rest(at: number): void {
    this.reset()
    this.isResting = true
    this.restsFrom = at
  }

  private rests(at: number): boolean {
    const recent = this.legs.filter((leg) => at - leg.at <= SHAKE_REST_MS && leg.dx >= SHAKE_LEG)
    if (at - (this.restsFrom ?? at) < SHAKE_REST_MS || recent.length > 1) {
      return true
    }
    this.isResting = false
    this.legs = []
    return false
  }

  feed(x: number, y: number, at: number): boolean {
    const before = this.last
    this.last = { x, y }
    const dx = before ? x - before.x : 0
    if (!before || Math.abs(dx) < 2) {
      return false
    }
    const sign = Math.sign(dx)
    const leg = this.legs.at(-1)
    if (leg?.sign === sign) {
      leg.dx += Math.abs(dx)
      leg.dy += Math.abs(y - before.y)
    } else {
      this.legs.push({ sign, dx: Math.abs(dx), dy: Math.abs(y - before.y), at })
    }
    this.legs = this.legs.filter((one) => at - one.at <= SHAKE_MS)
    if (this.isResting && this.rests(at)) {
      return false
    }
    const long = this.legs.filter((one) => one.dx >= SHAKE_LEG && one.dx > one.dy * 1.6)
    if (long.length < SHAKE_LEGS) {
      return false
    }
    this.legs = []
    return true
  }
}

/** Only the colour is asked: Kliv reads the pixel itself. Anything that needs finding or explaining goes to the AI. */
export function asksOnlyColour(question: string): boolean {
  const q = question.trim().toLowerCase()
  if (!/\b(colou?rs?|hex|rgb)\b/.test(q) || q.split(/\s+/).length > 6) {
    return false
  }
  return !/\b(how|why|teach|explain|which is|better|match|palette|all|name|text|font|button|of|change|good)\b/.test(
    q
  )
}

const COLOUR = /\[\[\s*colou?r\s+(\d{1,4})\s*,\s*(\d{1,4})\s*\]\]/gi
const PLACE = /\s*\[\[\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*\]\]/g
/** A place as big as this points at nothing. */
const MOST = 140_000

function takePlace(text: string): { text: string; place: AskBox | null } {
  let place: AskBox | null = null
  const words = text.replace(PLACE, (_all, ...numbers: string[]) => {
    const box = numbers.slice(0, 4).map(Number) as AskBox
    if (box.every((n) => n <= 1000) && box[2] >= 2 && box[3] >= 2 && box[2] * box[3] < MOST) {
      place ??= box
    }
    return ''
  })
  return { text: words.trim(), place }
}

function readLine(line: string): AskBlock {
  const { text, place } = takePlace(line)
  const step = /^(\d{1,2})[.)]\s+(.+)$/s.exec(text)
  if (step) {
    return { kind: 'step', text: step[2], n: Number(step[1]), place }
  }
  const bullet = /^[-*•]\s+(.+)$/s.exec(text)
  if (bullet) {
    return { kind: 'bullet', text: bullet[1], n: null, place }
  }
  const head = /^#{1,4}\s+(.+)$/s.exec(text)
  return head
    ? { kind: 'head', text: head[1], n: null, place }
    : { kind: 'text', text, n: null, place }
}

/** The answer exactly as the model wrote it, in pieces: nothing is cut. */
export function readAskAnswer(raw: string): AskAnswer {
  const blocks: AskBlock[] = []
  raw.split(/^```.*$/m).forEach((part, i) => {
    if (i % 2 === 1) {
      const code = part.replace(/^\n|\s+$/g, '')
      if (code) {
        blocks.push({ kind: 'code', text: code, n: null, place: null })
      }
      return
    }
    let joins = false
    for (const line of part.split('\n')) {
      const block = readLine(line.trim())
      const last = blocks.at(-1)
      if (!block.text) {
        joins = false
        if (block.place && last) {
          last.place ??= block.place
        }
      } else if (joins && block.kind === 'text' && last && last.kind !== 'head') {
        last.text += `\n${block.text}`
        last.place ??= block.place
      } else {
        blocks.push(block)
        joins = true
      }
    }
  })
  // Pins carry the steps' numbers, so beside steps nothing else gets one.
  if (blocks.some((block) => block.kind === 'step')) {
    for (const block of blocks) {
      block.place = block.kind === 'step' ? block.place : null
    }
  }
  if (blocks.length === 0) {
    throw new Error('It gave no answer')
  }
  return { blocks }
}

/** The AI says: this is for the live guide (kliv-guide.ts). */
export function wantsGuide({ blocks }: AskAnswer): boolean {
  return blocks.length === 1 && /^\[\[\s*guide\s*\]\]$/i.test(blocks[0].text)
}

/** Puts the real colour codes in. */
export function withColours(answer: AskAnswer, read: (x: number, y: number) => string): AskAnswer {
  const blocks = answer.blocks.map((block) => ({
    ...block,
    text: block.text.replace(COLOUR, (_all, x: string, y: string) => read(Number(x), Number(y)))
  }))
  return { blocks }
}

/** A few words: shown as a tag next to the thing, not as a card. */
export function isShortAnswer({ blocks }: AskAnswer): boolean {
  const [only] = blocks
  return (
    blocks.length === 1 && only.kind === 'text' && only.text.length <= 48 && !/\n/.test(only.text)
  )
}

/** The answer in words, to copy and for the next question. */
export function askAnswerWords({ blocks }: AskAnswer): string {
  return blocks
    .map(({ kind, text, n }) =>
      kind === 'step' ? `${n}. ${text}` : kind === 'bullet' ? `- ${text}` : text
    )
    .join('\n')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 $2')
    .replace(/\*\*|`/g, '')
    .replace(/(?<![\w*])\*([^*\s][^*]*)\*(?!\w)/g, '$1')
}
