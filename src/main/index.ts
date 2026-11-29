// Kliv: a menu-bar app. Shake the mouse (or press the shortcut) anywhere on the Mac to draw, ask and be shown.
import { Menu, Tray, app, globalShortcut, nativeImage } from 'electron'
import { openKliv, registerKliv, setShake } from './kliv/kliv'
import { readConnected } from './agents/store'
import { SHORTCUT, agentsFile, isFirstRun, openSettings, readSettings, registerSettings, saveShake } from './settings'

let tray: Tray | null = null

function menu(): Menu {
  const { shake } = readSettings()
  return Menu.buildFromTemplate([
    { label: 'Open Kliv', accelerator: SHORTCUT, click: openKliv },
    {
      label: 'Shake to open',
      type: 'checkbox',
      checked: shake,
      click: (item) => {
        saveShake(item.checked)
        turnShake(item.checked)
      }
    },
    { type: 'separator' },
    { label: 'Settings…', click: openSettings },
    { label: 'Quit Kliv', role: 'quit' }
  ])
}

function turnShake(on: boolean): void {
  setShake(on)
  tray?.setContextMenu(menu())
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', openSettings)
  app.dock?.hide()
  app.on('window-all-closed', () => {
    // A menu-bar app stays when its Settings window closes.
  })
  void app.whenReady().then(() => {
    registerKliv(() => readConnected(agentsFile()))
    registerSettings(turnShake)
    setShake(readSettings().shake)
    globalShortcut.register(SHORTCUT, openKliv)
    tray = new Tray(nativeImage.createEmpty())
    tray.setTitle('K')
    tray.setToolTip('Kliv')
    tray.setContextMenu(menu())
    if (isFirstRun()) {
      openSettings()
    }
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
}
