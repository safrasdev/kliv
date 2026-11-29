// Kliv's live guide: its own cursor explains, points and does things on the Mac.
// What the main process tells the layer, and what he answers.
import type { AskBlock, AskQuestion } from './kliv'

export type ScreenRect = { x: number; y: number; width: number; height: number }
/** How the thing is shown. "point" is the cursor alone. */
export type GuideMark = 'point' | 'circle' | 'box' | 'underline'
export const GUIDE_MARKS: readonly GuideMark[] = ['point', 'circle', 'box', 'underline']

/** work: it is busy; say: it talks and goes on; wait: he answers or says okay; confirm: yes or no. */
export type GuideMode = 'work' | 'say' | 'wait' | 'confirm'

export type GuideShow = {
  id: number
  mode: GuideMode
  blocks: AskBlock[]
  /** In the layer's own points. Null: the cursor stays where it is. */
  rect: ScreenRect | null
  mark: GuideMark
  /** "2 of 7", while a lesson runs. */
  step: string | null
  /** The word on the main button of wait and confirm. */
  okay: string
  hint: string
}

export type GuideReply = { kind: 'okay' | 'no' | 'stop' } | { kind: 'text'; text: string }

export type KlivGuideApi = {
  guide: (question: AskQuestion) => void
  guideDone: (id: number) => void
  guideReply: (reply: GuideReply) => void
  onGuideShow: (listener: (show: GuideShow) => void) => void
  onGuidePress: (listener: () => void) => void
  onGuideEnd: (listener: () => void) => void
  /** Kliv's window is under another one where its cursor is: it steps away, a note says where it is. */
  onGuideAway?: (listener: (away: GuideAway) => void) => void
  /** The mouse came onto (or left) what of the layer can be clicked now, e.g. the note's dot. */
  onHeld?: (listener: (isIn: boolean) => void) => void
  /** The note was clicked: bring Kliv's window to the front. */
  guideFront?: () => void
}

export type GuideAway = { isAway: boolean; isWaiting: boolean; app: string }

const OKAY =
  /^(?:(?:ok+(?:ay)?|k|yes|yep|yeah|ya|sure|do it|go ahead|please|got it|understood|i understand|understand|next|continue|go on|go|fine|good|great|clear|done|thanks|thank you) )+$/

/** "ok", "yes got it", "next": the lesson goes on. Anything else is a question. */
export function saysOkay(text: string): boolean {
  const said = text
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return said === '' || OKAY.test(`${said} `)
}

const SHOWN =
  /\b(do it|do this|do that|for me|live|real ?time|walk me through|show me around|guide me|step by step|take me|teach me all|explain (me )?(all|everything)|basics)\b/
const DONE =
  /^(please |can you |could you |now )*(fill|click|press|open|go to|select|choose|type|scroll|turn (on|off)|switch|enter|set|tick|untick)\b/

/** Asked for something to be done, or to be shown live: no need to ask the AI which it is. */
export function asksForGuide(question: string): boolean {
  const q = question.trim().toLowerCase()
  // A /call goes to that agent first; it decides whether to guide.
  return !q.startsWith('/call') && (SHOWN.test(q) || DONE.test(q))
}
