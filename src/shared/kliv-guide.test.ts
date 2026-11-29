import { describe, expect, it } from 'vitest'
import { asksForGuide, saysOkay } from './kliv-guide'

describe('okay', () => {
  it('is every way of saying go on', () => {
    for (const text of [
      '',
      'ok',
      'Okay!',
      'yes got it',
      'next',
      'ok continue',
      'k',
      'Understood.'
    ]) {
      expect(saysOkay(text), text).toBe(true)
    }
  })
  it('is not a doubt', () => {
    for (const text of ['ok but why?', 'what is this', 'no', 'go back', 'yes but the colour']) {
      expect(saysOkay(text), text).toBe(false)
    }
  })
})

describe('asking for the guide', () => {
  it('is doing or showing', () => {
    for (const q of [
      'fill the form',
      'fill this for me',
      'explain me all basics about this app',
      'walk me through this page',
      'click the blue button',
      'open settings',
      'teach me all about filters',
      'show me live how this works'
    ]) {
      expect(asksForGuide(q), q).toBe(true)
    }
  })
  it('is not a plain question', () => {
    for (const q of [
      'what is this page',
      'this color',
      'where is the settings',
      'is this form good',
      'translate this',
      'why is it open'
    ]) {
      expect(asksForGuide(q), q).toBe(false)
    }
  })
})

describe('a /call is never a guide by itself', () => {
  it('"/call max do it for me" goes to Max first', () => {
    expect(asksForGuide('/call max do it for me')).toBe(false)
    expect(asksForGuide('/call kliv show me how')).toBe(false)
  })
})
