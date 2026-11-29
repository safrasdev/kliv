// What the AI said, on the screen, and the last few turns for the next question.
import {
  askAnswerWords,
  isShortAnswer,
  withColours,
  type AskAnswer,
  type AskPicture,
  type KlivApi
} from '../../../shared/kliv'
import type { AskAnswerView, Where } from './ask-answer'
import type { Point } from './ask-pen'
import { colorAtPoint } from './ask-picture'

const REMEMBERED = 3

export class AskSaid {
  earlier: { question: string; answer: string }[] = []

  constructor(
    private readonly api: KlivApi,
    private readonly view: AskAnswerView
  ) {
    // A source in an answer.
    window.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest('.link') : null
      if (link instanceof HTMLElement && link.dataset.url) {
        api.openLink(link.dataset.url)
      }
    })
  }

  forget(): void {
    this.earlier = []
  }

  answer(
    question: string,
    written: AskAnswer,
    picture: AskPicture,
    where: Where,
    cursor: Point
  ): void {
    const answer = withColours(written, (x, y) => colorAtPoint(picture, x / 1000, y / 1000))
    const words = askAnswerWords(answer)
    if (/^#[0-9A-F]{6}$/.test(words)) {
      this.color(question, words)
      return
    }
    this.remember(question, words)
    if (!isShortAnswer(answer)) {
      this.view.showCard(question, answer, { ...where, cursor })
      return
    }
    const { place } = answer.blocks[0]
    this.view.showTag(words, {
      place,
      onClick: place ? undefined : () => this.api.copy(words)
    })
  }

  color(question: string, color: string): void {
    this.remember(question, color)
    this.view.showTag(color, { color, onClick: () => this.api.copy(color) })
  }

  private remember(question: string, answer: string): void {
    this.earlier = [...this.earlier, { question, answer }].slice(-REMEMBERED)
  }

  failed(question: string, error: string, where: Where): void {
    if (error === 'no-permission') {
      this.view.showCard(
        question,
        {
          blocks: [{ kind: 'text', text: 'Kliv can’t see the screen yet.', n: null, place: null }]
        },
        where,
        { label: 'Allow Screen Recording', run: () => this.api.openPermission() }
      )
      return
    }
    if (error === 'no-accessibility') {
      this.view.showCard(
        question,
        {
          blocks: [
            {
              kind: 'text',
              text: 'Kliv can’t pass clicks through or point at buttons yet: it needs Accessibility.',
              n: null,
              place: null
            }
          ]
        },
        where,
        { label: 'Allow Accessibility', run: () => this.api.openPermission('accessibility') }
      )
      return
    }
    this.view.showTag(error)
  }
}
