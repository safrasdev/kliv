import { describe, expect, it } from 'vitest'
import {
  ShakeDetector,
  askAnswerWords,
  asksOnlyColour,
  isShortAnswer,
  readAskAnswer,
  withColours
} from './kliv'

function run(points: [number, number][], stepMs: number): number {
  const shake = new ShakeDetector()
  return points.filter(([x, y], i) => shake.feed(x, y, i * stepMs)).length
}

/** Left and right, `legs` times, in steps of 30. */
function zigzag(legs: number, width: number, rise = 0): [number, number][] {
  const points: [number, number][] = [[500, 500]]
  let x = 500
  let y = 500
  for (let leg = 0; leg < legs; leg += 1) {
    for (let done = 0; done < width; done += 30) {
      x += leg % 2 ? -30 : 30
      y += rise
      points.push([x, y])
    }
  }
  return points
}

describe('a shake', () => {
  it('is five long quick strokes', () => {
    expect(run(zigzag(6, 150), 16)).toBe(1)
  })
  it('is not a normal move, a slow one, a small wiggle or scribbling up and down', () => {
    expect(run(zigzag(2, 600), 16)).toBe(0)
    expect(run(zigzag(6, 150), 60)).toBe(0)
    expect(run(zigzag(14, 60), 16)).toBe(0)
    expect(run(zigzag(6, 150, 30), 16)).toBe(0)
  })
  it('that goes on after it opened or closed something does nothing more, until the hand was calm', () => {
    const shake = new ShakeDetector()
    let seen = 0
    const feed = (points: [number, number][], from: number): number => {
      points.forEach(([x, y], i) => {
        if (shake.feed(x, y, from + i * 16)) {
          seen += 1
          shake.rest(from + i * 16)
        }
      })
      return from + points.length * 16
    }
    const end = feed(zigzag(26, 150), 0)
    expect(seen).toBe(1)
    const calm = feed(
      [
        [500, 500],
        [510, 500],
        [520, 500]
      ],
      end + 700
    )
    feed(zigzag(8, 150), calm + 100)
    expect(seen).toBe(2)
  })
  it('to close, after the mouse stood still since it opened, counts at once', () => {
    const shake = new ShakeDetector()
    shake.rest(0)
    expect(zigzag(6, 150).filter(([x, y], i) => shake.feed(x, y, 5000 + i * 16)).length).toBe(1)
  })
  it('counts again after it was seen', () => {
    expect(run(zigzag(12, 150), 16)).toBe(2)
  })
})

describe('only the colour', () => {
  it('is read from the screen', () => {
    for (const q of [
      'this color',
      'color code',
      'just color code',
      'what colour is this',
      'hex?'
    ]) {
      expect(asksOnlyColour(q), q).toBe(true)
    }
  })
  it('is not for a question that needs looking', () => {
    for (const q of [
      'how do I change the colour',
      'colour of the sign up button',
      'is this a good color',
      'what is this'
    ]) {
      expect(asksOnlyColour(q), q).toBe(false)
    }
  })
})

describe('the answer', () => {
  it('is free: long text, lists and code stay whole', () => {
    const long = 'word '.repeat(600).trim()
    const { blocks } = readAskAnswer(
      `${long}\n\nSecond one,\ntwo lines.\n- a\n- b\n\`\`\`js\nlet a = 1\n\nlet b\n\`\`\``
    )
    expect(blocks.map((block) => block.kind)).toEqual(['text', 'text', 'bullet', 'bullet', 'code'])
    expect(blocks[0].text).toBe(long)
    expect(blocks[1].text).toBe('Second one,\ntwo lines.')
    expect(blocks[4].text).toBe('let a = 1\n\nlet b')
  })
  it('marks steps, and only steps when there are some', () => {
    const { blocks } = readAskAnswer(
      'Two steps. [[1,2,3,4]]\n1. Click it [[10,20,30,40]]\n2. Then wait'
    )
    expect(blocks).toEqual([
      { kind: 'text', text: 'Two steps.', n: null, place: null },
      { kind: 'step', text: 'Click it', n: 1, place: [10, 20, 30, 40] },
      { kind: 'step', text: 'Then wait', n: 2, place: null }
    ])
  })
  it('drops impossible and huge places, never the words', () => {
    expect(readAskAnswer('Here [[1200,0,5,5]]').blocks[0]).toMatchObject({
      text: 'Here',
      place: null
    })
    expect(readAskAnswer('This [[0,0,900,900]]').blocks[0]).toMatchObject({
      text: 'This',
      place: null
    })
  })
  it('is short when it is a few words', () => {
    expect(isShortAnswer(readAskAnswer('Here [[10,20,30,40]]'))).toBe(true)
    expect(isShortAnswer(readAskAnswer('One.\n\nTwo.'))).toBe(false)
  })
  it('gets real colour codes', () => {
    const answer = withColours(
      readAskAnswer('The button is [[colour 500,20]].'),
      (x, y) => `#${x}${y}`
    )
    expect(askAnswerWords(answer)).toBe('The button is #50020.')
  })
  it('says so when there is none', () => {
    expect(() => readAskAnswer(' \n ')).toThrow()
  })
})
