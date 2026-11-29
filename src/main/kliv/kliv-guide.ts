// The one live guide of the layer, if there is one.
import type { AskQuestion } from '../../shared/kliv'
import type { GuideReply } from '../../shared/kliv-guide'
import type { GuideDriver } from './guide/guide-ai'
import { GuideSession } from './guide/guide-session'
import { askDisplay, askLayer, askLayerId, focusAskLayer, releaseAskKeys } from './kliv-window'

let guide: GuideSession | null = null

export const isGuideOn = (): boolean => guide !== null

export function endGuide(): void {
  guide?.end()
}

export function startGuide(question: AskQuestion, driver: GuideDriver, ended: () => void): void {
  const layer = askLayer()
  const display = askDisplay()
  if (!layer || !display) {
    ended()
    return
  }
  const session = new GuideSession({
    layer,
    layerId: askLayerId(),
    display,
    focus: focusAskLayer,
    release: releaseAskKeys,
    driver,
    ended: () => {
      if (guide === session) {
        guide = null
        ended()
      }
    }
  })
  guide = session
  void session.start(question).catch(() => session.end())
}

export function registerGuide(on: (channel: string, run: (value: unknown) => void) => void): void {
  on('klivGuide:done', (id) => guide?.cursor.isDrawn(Number(id)))
  on('klivGuide:front', () => guide?.cursor.front())
  on('klivGuide:reply', (value) => {
    const reply = value as GuideReply
    if (reply.kind === 'stop') {
      endGuide()
    } else if (reply.kind === 'text') {
      guide?.cursor.reply({ kind: 'text', text: String(reply.text).slice(0, 4000) })
    } else {
      guide?.cursor.reply({ kind: reply.kind === 'okay' ? 'okay' : 'no' })
    }
  })
}
