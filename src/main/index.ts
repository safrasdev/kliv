// Kliv: a menu-bar app. Shake the mouse (or press the shortcut) anywhere on the Mac to draw, ask and be shown.
import { Menu, Tray, app, globalShortcut, nativeImage } from 'electron'
import { join } from 'node:path'
import { openKliv, registerKliv, setShake } from './kliv/kliv'
import { readConnected } from './agents/store'
import { intoChat } from './agents/into-chat'
import { startWire } from './agents/wire'
import { agentSaid } from './kliv/kliv-call'
import { klivData } from './paths'
import { SHORTCUT, agentsFile, openSettings, readSettings, registerSettings, saveShake } from './settings'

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
    // The channel agents answer through (kliv say); a /call goes into the agent's real chat.
    let cli: string | null = null
    void startWire(klivData('wire'), agentSaid)
      .then((wire) => {
        cli = wire.cli
      })
      .catch(() => {})
    registerKliv(
      () => readConnected(agentsFile()),
      intoChat({ cli: () => cli, command: () => readSettings().deliver ?? null, shots: klivData('shots') })
    )
    registerSettings(turnShake)
    setShake(readSettings().shake)
    globalShortcut.register(SHORTCUT, openKliv)
    // Kliv's cursor; tray@2x.png next to it is picked on Retina screens.
    tray = new Tray(nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'tray.png')))
    tray.setToolTip('Kliv')
    tray.setContextMenu(menu())
    // Opened from Finder or the Dock: show that Kliv is there (a menu-bar icon alone is easy to miss).
    openSettings()
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
}
