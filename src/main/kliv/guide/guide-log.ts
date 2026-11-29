// What the guide did, on this Mac only, to find out why something did not work. Never what was typed.
import { readFileSync, writeFileSync } from 'node:fs'
import { klivData } from '../../paths'

const KEPT = 300

function logGuide(tool: string, args: Record<string, unknown>, done: string, result: string): void {
  try {
    const path = klivData('guide.log')
    const { id, text, role, place, key, direction, what, picture } = args
    const line = JSON.stringify({
      at: new Date().toISOString(),
      tool,
      id,
      text,
      role,
      place,
      key,
      direction,
      what,
      picture,
      done,
      result: result.slice(0, 160)
    })
    let before: string[] = []
    try {
      before = readFileSync(path, 'utf8').split('\n').filter(Boolean)
    } catch {
      // The first line.
    }
    writeFileSync(path, `${[...before.slice(-KEPT), line].join('\n')}\n`, { mode: 0o600 })
  } catch {
    // Never in the way of the work.
  }
}

export async function logged<T>(
  work: { lastDone: string },
  tool: string,
  args: Record<string, unknown>,
  run: () => Promise<T>
): Promise<T> {
  try {
    const result = await run()
    logGuide(tool, args, work.lastDone, 'ok')
    return result
  } catch (error) {
    logGuide(tool, args, work.lastDone, error instanceof Error ? error.message : 'failed')
    throw error
  }
}
