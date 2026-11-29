// The page of the Kliv layer (src/main/kliv). Plain code, no framework: it must be light and open at once.
import type { KlivApi } from '../../../shared/kliv'
import type { KlivGuideApi } from '../../../shared/kliv-guide'
import { AskLayer } from './ask-layer'

declare global {
  // eslint-disable-next-line typescript/consistent-type-definitions -- Window can only be extended as an interface
  interface Window {
    kliv?: KlivApi & KlivGuideApi
  }
}

if (window.kliv) {
  const layer = new AskLayer(window.kliv)
  window.kliv.onStart((at) => {
    document.documentElement.style.setProperty('--menu', `${at.top ?? 0}px`)
    layer.start(at)
  })
  window.kliv.onOff(() => layer.leave(true))
  window.kliv.onNeeds?.((what) => layer.needs(what))
  window.kliv.onKept((at) => layer.kept(at))
  window.kliv.onWho?.((name) => layer.who(name))
  window.kliv.onNote?.((note) => layer.note(note))
  window.kliv.ready()
}
