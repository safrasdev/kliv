// What goes to the AI with a question, and the colour questions that need no AI.
import {
  asksOnlyColour,
  readAskAnswer,
  type AskPicture,
  type AskQuestion
} from '../../../shared/kliv'
import type { AskInk } from './ask-ink'
import { colorAtPoint, colorOfStroke, describeDrawing, pictureToSend } from './ask-picture'
import type { Where } from './ask-answer'
import { strokeRect, type Point } from './ask-pen'

/** As the AI says it when it should be shown live. */
export const GUIDE = readAskAnswer('[[guide]]')

type Screen = { width: number; height: number }

export async function requestOf(
  question: string,
  picture: AskPicture,
  ink: AskInk,
  cursor: Point,
  earlier: AskQuestion['earlier']
): Promise<AskQuestion> {
  const screen: Screen = { width: innerWidth, height: innerHeight }
  return {
    question,
    jpeg: await pictureToSend(picture, ink.strokes, screen),
    notes: describeDrawing(ink.strokes, cursor, screen),
    earlier
  }
}

/** The colour he asks for, read from the screen; null when the AI has to answer. */
export function colorAsked(
  question: string,
  picture: AskPicture,
  ink: AskInk,
  cursor: Point
): string | null {
  const circle = ink.strokes.findLast((stroke) => stroke.isClosed)
  if (!asksOnlyColour(question) || (!circle && ink.hasStrokes)) {
    return null
  }
  const screen: Screen = { width: innerWidth, height: innerHeight }
  return circle
    ? colorOfStroke(picture, circle, screen)
    : colorAtPoint(picture, cursor.x / screen.width, cursor.y / screen.height)
}

/** Where he is and what he means, as the question is sent. */
export function whereOf(ink: AskInk, cursor: Point): Where {
  const circled = ink.strokes.findLast((stroke) => stroke.isClosed) ?? ink.strokes.at(-1)
  return { cursor: { ...cursor }, drawn: circled ? strokeRect(circled.points) : null }
}
