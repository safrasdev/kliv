// A window as the guide reads it: the helper's tree in short lines, and finding a thing in it by its words.

export type TreeLine = { id: number; depth: number; text: string }
export type Target = { id?: number; text?: string; role?: string }

const LINE = /^(\t*)(\d+) (.+)$/
/** Lines that only hold others. */
const EMPTY = /^(container|group|split group|scroll area|generic|image|unlabeled image|splitter)$/i
const INTERACTIVE =
  /^(button|link|tab|menu|pop|toggle|checkbox|radio|switch|text field|text area|search|combo|slider|bookmark|row|outline row|cell)/i
const SHORT = 26_000

export function readTree(treeText: string): TreeLine[] {
  return treeText.split('\n').flatMap((line) => {
    const part = LINE.exec(line)
    return part ? [{ depth: part[1].length, id: Number(part[2]), text: part[3] }] : []
  })
}

const plain = (text: string): string =>
  text
    .replace(/,? Secondary Actions:.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()

/** What the AI gets: no empty boxes, no action lists, hardly any indent. */
export function shortTree(lines: readonly TreeLine[], find = ''): string {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const kept = lines.flatMap((line) => {
    const text = plain(line.text)
    if (EMPTY.test(text)) {
      return []
    }
    const said = text.toLowerCase()
    return words.length === 0 || words.some((word) => said.includes(word))
      ? [`${' '.repeat(Math.min(4, line.depth >> 2))}${line.id} ${text.slice(0, 160)}`]
      : []
  })
  const all = kept.join('\n')
  return all.length <= SHORT
    ? all
    : `${all.slice(0, SHORT)}\n… more: call look with find to search the rest`
}

/** Only what is new since the last look. */
export function newLines(before: readonly TreeLine[], now: readonly TreeLine[]): TreeLine[] {
  const seen = new Map<string, number>()
  for (const { text } of before) {
    seen.set(text, (seen.get(text) ?? 0) + 1)
  }
  return now.filter(({ text }) => {
    const left = seen.get(text) ?? 0
    seen.set(text, left - 1)
    return left <= 0
  })
}

const bare = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** The line meant by these words; ids win only when they still carry the words. */
export function findLine(
  lines: readonly TreeLine[],
  target: Target,
  isOnScreen: (id: number) => boolean = () => true
): TreeLine | null {
  const wanted = bare(target.text ?? '')
  const byId = target.id === undefined ? undefined : lines.find((line) => line.id === target.id)
  if (byId && (!wanted || bare(byId.text).includes(wanted))) {
    return byId
  }
  if (!wanted) {
    return null
  }
  const role = bare(target.role ?? '')
  let best: TreeLine | null = null
  let bestScore = 0
  for (const line of lines) {
    const text = bare(plain(line.text))
    if (!text.includes(wanted)) {
      continue
    }
    const isWhole = text === wanted || text.endsWith(` ${wanted}`)
    const score =
      wanted.length / text.length +
      (isWhole ? 1 : 0) +
      (role && text.startsWith(role) ? 0.8 : 0) +
      (INTERACTIVE.test(line.text) ? 0.3 : 0) +
      (isOnScreen(line.id) ? 0.25 : 0)
    if (score > bestScore) {
      best = line
      bestScore = score
    }
  }
  return best
}
