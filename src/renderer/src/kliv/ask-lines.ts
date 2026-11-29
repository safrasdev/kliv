// One clean line from each step to its place: it leaves both ends straight, bends softly between, ends in a dot.
import type { Point } from './ask-pen'

const SVG = 'http://www.w3.org/2000/svg'
/** Longer lines would run over the screen: those show only for the step under the mouse. */
const FAR = 260

/** Hidden where it would run over the card itself. */
export type Line = { from: Point; to: Point; isHidden?: boolean }

function make(name: string, attributes: Record<string, string>): SVGElement {
  const element = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value)
  }
  return element
}

function curve({ from, to }: Line): string {
  const bend = Math.max(18, Math.abs(to.x - from.x) * 0.5) * (Math.sign(to.x - from.x) || 1)
  return `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`
}

/** From the place to the card. Drawn again in place when the card is dragged. */
export function drawLines(svg: SVGSVGElement, lines: readonly Line[]): void {
  const isFar = lines.some(({ from, to }) => Math.hypot(to.x - from.x, to.y - from.y) > FAR)
  svg.classList.toggle('far', isFar)
  if (svg.childElementCount === lines.length) {
    lines.forEach((line, i) => {
      const group = svg.children[i]
      group.classList.toggle('hidden', line.isHidden === true)
      for (const path of group.querySelectorAll('path')) {
        path.setAttribute('d', curve(line))
      }
      for (const dot of group.querySelectorAll('circle')) {
        dot.setAttribute('cx', String(line.to.x))
        dot.setAttribute('cy', String(line.to.y))
      }
    })
    return
  }
  svg.replaceChildren(
    ...lines.map((line, i) => {
      const group = make('g', { style: `--i:${i}`, class: line.isHidden ? 'hidden' : '' })
      const d = curve(line)
      group.append(
        make('path', { d, class: 'edge', pathLength: '1' }),
        make('path', { d, class: 'core', pathLength: '1' }),
        make('circle', { cx: String(line.to.x), cy: String(line.to.y), r: '5.5', fill: '#fff' }),
        make('circle', { cx: String(line.to.x), cy: String(line.to.y), r: '3.4', fill: '#ffab4d' })
      )
      return group
    })
  )
}

export function liftLine(svg: SVGSVGElement, index: number | null): void {
  svg.classList.toggle('lifted', index !== null)
  Array.from(svg.children).forEach((group, i) => group.classList.toggle('on', i === index))
}
