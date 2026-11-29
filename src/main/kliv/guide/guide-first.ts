// What the guide's AI knows when it starts: the picture, the window in front, what was said before, what he asks.
import type { AskQuestion } from '../../../shared/kliv'
import type { GuidePart } from './guide-ai'
import { shortTree } from './guide-tree'
import type { GuideWindow } from './guide-window'

export function firstParts(
  question: AskQuestion,
  app: string | null,
  window: GuideWindow | null
): GuidePart[] {
  const inFront = window
    ? `IN FRONT: ${window.app}, window "${window.title}"\n${shortTree(window.lines)}`
    : `IN FRONT: ${app ?? 'unknown'} (its things can not be read, use look with picture)`
  const earlier = question.earlier
    .map((turn) => `He asked: ${turn.question}\nYou said: ${turn.answer}`)
    .join('\n')
  const words = [
    earlier && `EARLIER\n${earlier}`,
    question.notes,
    inFront,
    `THEY SAY: ${question.question}`
  ]
  return [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: Buffer.from(question.jpeg).toString('base64')
      }
    },
    { type: 'text', text: words.filter(Boolean).join('\n\n') }
  ]
}
