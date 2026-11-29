// Where Claude Code and Codex are. An app opened from Finder gets a short PATH (/usr/bin:/bin:...), so the usual
// install places are tried too, and added to the PATH every agent run gets (an npm-installed CLI needs `node`).
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

type Env = { PATH?: string; HOME?: string }

function usualDirs(home: string): string[] {
  return [join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin']
}

/** PATH with the usual install places in front of what it had (each once). */
export function toolPath(env: Env = process.env): string {
  const had = (env.PATH ?? '').split(':').filter(Boolean)
  const add = usualDirs(env.HOME ?? homedir()).filter((dir) => !had.includes(dir))
  return [...add, ...had].join(':')
}

function findTool(name: string, extra: string[], env: Env, exists: (path: string) => boolean): string | null {
  const home = env.HOME ?? homedir()
  const onPath = (env.PATH ?? '').split(':').filter(Boolean)
  const dirs = [...onPath, ...usualDirs(home), ...extra.map((dir) => join(home, dir))]
  return dirs.map((dir) => join(dir, name)).find((path) => exists(path)) ?? null
}

export function findClaude(env: Env = process.env, exists: (path: string) => boolean = existsSync): string | null {
  return findTool('claude', [join('.claude', 'local')], env, exists)
}

export function findCodex(env: Env = process.env, exists: (path: string) => boolean = existsSync): string | null {
  return findTool('codex', [], env, exists)
}

/** The command to run, or an error a person can act on. */
export function claudeCommand(): string {
  const found = findClaude()
  if (!found) {
    throw new Error('Kliv needs Claude Code: install it and sign in once (claude.ai/code).')
  }
  return found
}

export function codexCommand(): string {
  const found = findCodex()
  if (!found) {
    throw new Error('Codex is not installed on this Mac.')
  }
  return found
}
