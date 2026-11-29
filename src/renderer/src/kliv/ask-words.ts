// The AI's own words as elements: paragraphs, lists, code, bold. Text only, never HTML from the answer.
import type { AskBlock } from '../../../shared/kliv'

const LINK = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/

function put(parent: HTMLElement, text: string): void {
  for (const part of text.split(
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*\*(?!\w))/
  )) {
    const link = LINK.exec(part)
    if (link) {
      const element = document.createElement('button')
      element.type = 'button'
      element.className = 'link'
      element.dataset.url = link[2]
      element.textContent = link[1]
      parent.append(element)
      continue
    }
    const bold = /^\*\*(.+)\*\*$/.exec(part)
    const code = /^`(.+)`$/.exec(part)
    const slanted = bold ? null : /^\*(.+)\*$/.exec(part)
    if (bold || code || slanted) {
      const element = document.createElement(bold ? 'strong' : code ? 'code' : 'em')
      element.textContent = bold?.[1] ?? code?.[1] ?? slanted?.[1] ?? ''
      parent.append(element)
    } else if (part) {
      parent.append(part)
    }
  }
}

/** Each block's element, in order. A block that points at something carries its number. */
export function wordsOf(blocks: readonly AskBlock[]): { box: HTMLElement; rows: HTMLElement[] } {
  const box = document.createElement('div')
  box.className = 'words'
  let pins = 0
  // One place gets a ring, so it needs no number.
  const isOne = blocks.filter((block) => block.place).length === 1
  const rows = blocks.map((block) => {
    const row = document.createElement(block.kind === 'code' ? 'pre' : 'div')
    row.className = block.kind
    if (block.kind === 'code') {
      row.textContent = block.text
      box.append(row)
      return row
    }
    if ((block.place && !isOne) || block.kind === 'step' || block.kind === 'bullet') {
      pins += block.place ? 1 : 0
      const mark = document.createElement('i')
      mark.textContent =
        block.n !== null ? String(block.n) : block.place && !isOne ? String(pins) : ''
      row.append(mark)
      row.classList.toggle('numbered', mark.textContent !== '')
    }
    const text = document.createElement('span')
    put(text, block.text)
    row.append(text)
    box.append(row)
    return row
  })
  return { box, rows }
}
