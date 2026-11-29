import { describe, expect, it } from 'vitest'
import { findLine, newLines, readTree, shortTree } from './guide-tree'

const TREE = `App=x (pid 1)
Window: "Shop", App: X.

0 standard window Shop
\t1 container
\t\t2 button Orders, Secondary Actions: scroll to visible
\t\t3 text Orders today are 12
\t\t4 text field (settable) Business name
\t\t5 image`

describe('a window', () => {
  const lines = readTree(TREE)
  it('is read in short lines without empty boxes', () => {
    expect(shortTree(lines)).toBe(
      '0 standard window Shop\n2 button Orders\n3 text Orders today are 12\n4 text field (settable) Business name'
    )
    expect(shortTree(lines, 'business')).toBe('4 text field (settable) Business name')
  })
  it('finds a thing by its words, not by an id that now means something else', () => {
    expect(findLine(lines, { text: 'Orders' })?.id).toBe(2)
    expect(findLine(lines, { id: 3, text: 'Business name' })?.id).toBe(4)
    expect(findLine(lines, { id: 4 })?.id).toBe(4)
    expect(findLine(lines, { text: 'Nothing like it' })).toBeNull()
  })
  it('says what is new', () => {
    const later = readTree(`${TREE}\n\t6 dialog Saved`)
    expect(newLines(lines, later).map((line) => line.text)).toEqual(['dialog Saved'])
  })
})
