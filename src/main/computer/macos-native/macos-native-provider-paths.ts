// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
// Where Kliv Cursor.app lives. The helper only answers a caller in the same place (see
// native/kliv-helper/Sources/KlivHelperCore/TrustedKlivApplication.swift), so these two paths are fixed:
//   packaged: <Kliv.app>/Contents/Resources/Kliv Cursor.app
//   dev:      <checkout>/native/kliv-helper/.build/Kliv Cursor.app   (node scripts/build-helpers.mjs)
import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const KLIV_HELPER_APP_NAME = 'Kliv Cursor.app'
export const KLIV_HELPER_EXECUTABLE_NAME = 'kliv-helper'
export function klivHelperMissingMessage(): string {
  return app.isPackaged
    ? 'Kliv Cursor.app is missing from this copy of Kliv; reinstall Kliv.'
    : 'Kliv Cursor.app was not found; run `node scripts/build-helpers.mjs` and restart Kliv.'
}

export function klivHelperAppPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, KLIV_HELPER_APP_NAME)
    : join(app.getAppPath(), 'native', 'kliv-helper', '.build', KLIV_HELPER_APP_NAME)
}

export function resolveKlivHelperExecutablePath(): string | null {
  const executablePath = join(klivHelperAppPath(), 'Contents', 'MacOS', KLIV_HELPER_EXECUTABLE_NAME)
  return existsSync(executablePath) ? executablePath : null
}
