import type { ContextBridge, IpcRenderer } from 'electron'

// Raw require keeps the sandboxed preload standalone in the CJS build.
const electron: { contextBridge: ContextBridge; ipcRenderer: IpcRenderer } = require('electron')
const { contextBridge, ipcRenderer } = electron

contextBridge.exposeInMainWorld('klivSettings', {
  view: () => ipcRenderer.invoke('settings:view'),
  shake: (on: boolean) => ipcRenderer.invoke('settings:shake', on),
  agent: (row: unknown) => ipcRenderer.invoke('settings:agent', row),
  open: (page: 'screen' | 'accessibility' | 'helper') => ipcRenderer.invoke('settings:open', page)
})
