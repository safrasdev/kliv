import type { ContextBridge, IpcRenderer } from 'electron'
import type { AskAnswer, KlivApi } from '../shared/kliv'
import type { GuideAway, GuideShow, KlivGuideApi } from '../shared/kliv-guide'

// Raw require keeps the sandboxed preload standalone in the CJS build.
const electron: { contextBridge: ContextBridge; ipcRenderer: IpcRenderer } = require('electron')
const { contextBridge, ipcRenderer } = electron

const api: KlivApi & KlivGuideApi = {
  guide: (question) => ipcRenderer.send('klivGuide:start', question),
  guideDone: (id) => ipcRenderer.send('klivGuide:done', id),
  guideReply: (reply) => ipcRenderer.send('klivGuide:reply', reply),
  onGuideShow: (listener) => {
    ipcRenderer.on('klivGuide:show', (_event, show: GuideShow) => listener(show))
  },
  onGuidePress: (listener) => {
    ipcRenderer.on('klivGuide:press', () => listener())
  },
  onGuideEnd: (listener) => {
    ipcRenderer.on('klivGuide:end', () => listener())
  },
  onGuideAway: (listener) => {
    ipcRenderer.on('klivGuide:away', (_event, away: GuideAway) => listener(away))
  },
  onHeld: (listener) => {
    ipcRenderer.on('kliv:held', (_event, isIn: boolean) => listener(isIn))
  },
  guideFront: () => ipcRenderer.send('klivGuide:front'),
  ready: () => ipcRenderer.send('kliv:ready'),
  shot: () => ipcRenderer.invoke('kliv:shot'),
  ask: (question) => ipcRenderer.invoke('kliv:ask', question),
  warm: () => ipcRenderer.send('kliv:warm'),
  stop: () => ipcRenderer.send('kliv:stop'),
  leave: (keep, card) => ipcRenderer.send('kliv:leave', { keep, card }),
  onKept: (listener) => {
    ipcRenderer.on('kliv:kept', (_event, at: { x: number; y: number }) => listener(at))
  },
  hot: (rect) => ipcRenderer.send('kliv:hot', rect),
  click: (x, y) => ipcRenderer.send('kliv:click', [x, y]),
  scroll: (x, y, dx, dy) => ipcRenderer.send('kliv:scroll', [x, y, dx, dy]),
  copy: (text) => ipcRenderer.send('kliv:copy', text),
  openPermission: (page) => ipcRenderer.send('kliv:openPermission', page),
  onNeeds: (listener) => {
    ipcRenderer.on('kliv:needs', (_event, what: 'accessibility') => listener(what))
  },
  openLink: (url) => ipcRenderer.send('kliv:openLink', url),
  onStep: (listener) => {
    ipcRenderer.on('kliv:step', (_event, step: string) => listener(step))
  },
  onStart: (listener) => {
    ipcRenderer.on('kliv:start', (_event, at: { x: number; y: number; top?: number }) =>
      listener(at)
    )
  },
  onOff: (listener) => {
    ipcRenderer.on('kliv:off', () => listener())
  },
  onWho: (listener) => {
    ipcRenderer.on('kliv:who', (_event, name: string | null) => listener(name))
  },
  onNote: (listener) => {
    ipcRenderer.on(
      'kliv:note',
      (_event, note: { from: string; answer: AskAnswer; using: boolean }) => listener(note)
    )
  }
}
contextBridge.exposeInMainWorld('kliv', api)
