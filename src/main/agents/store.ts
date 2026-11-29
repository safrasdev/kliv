// The agents the user switched on in Settings, each with the name they call it by (/call <name>).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { AgentKind } from './find'

/** `chat`: the session's own name (its title), which a send command uses to find the chat. */
export type Connected = { name: string; kind: AgentKind; cwd: string; sessionId: string | null; chat?: string | null }

export function readConnected(file: string): Connected[] {
  try {
    const list = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown) : []
    return Array.isArray(list)
      ? list.filter(
          (one): one is Connected =>
            typeof one?.name === 'string' &&
            one.name.trim() !== '' &&
            (one.kind === 'claude' || one.kind === 'codex') &&
            typeof one.cwd === 'string'
        )
      : []
  } catch {
    return []
  }
}

export function writeConnected(file: string, list: Connected[]): void {
  writeFileSync(file, `${JSON.stringify(list, null, 2)}\n`)
}

/** By name, any case; "kliv" is Kliv itself and never an agent. */
export function connectedNamed(list: Connected[], name: string): Connected | null {
  const low = name.trim().toLowerCase()
  return low === 'kliv' ? null : (list.find((one) => one.name.toLowerCase() === low) ?? null)
}
