// Kliv's own folder (~/Library/Application Support/Kliv): settings, connected agents, usage and guide logs.
import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function klivData(...parts: string[]): string {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  return join(dir, ...parts)
}
