// Kliv's answer channel: a tiny server on this Mac only (127.0.0.1, a new secret each start), and the `kliv` command
// agents run to answer (kliv say --ask N "answer"). Port and secret sit in files only this user can read.
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { CLI_SCRIPT } from './deliver'

export type Say = { ask: number | null; from: string; text: string }
export type Wire = { cli: string; close: () => void }

const MOST_BYTES = 200_000

/** `dir` gets port, token and bin/kliv. `onSay` says whether the answer was taken. */
export function startWire(dir: string, onSay: (say: Say) => boolean): Promise<Wire> {
  const token = randomBytes(24).toString('hex')
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (request.method !== 'POST' || url.pathname !== '/say' || request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end()
      return
    }
    let body = ''
    request.on('data', (part: Buffer) => {
      body += part.toString()
      if (body.length > MOST_BYTES) {
        request.destroy()
      }
    })
    request.on('end', () => {
      const ask = Number.parseInt(url.searchParams.get('ask') ?? '', 10)
      let taken = false
      try {
        taken = onSay({
          ask: Number.isFinite(ask) ? ask : null,
          from: (url.searchParams.get('from') ?? 'agent').slice(0, 60),
          text: body.trim()
        })
      } catch {
        // A bad answer is refused; it never takes Kliv down.
      }
      response.writeHead(taken ? 200 : 400).end()
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      mkdirSync(join(dir, 'bin'), { recursive: true, mode: 0o700 })
      writeFileSync(join(dir, 'port'), `${port}\n`, { mode: 0o600 })
      writeFileSync(join(dir, 'token'), `${token}\n`, { mode: 0o600 })
      chmodSync(join(dir, 'token'), 0o600)
      const cli = join(dir, 'bin', 'kliv')
      writeFileSync(cli, CLI_SCRIPT, { mode: 0o755 })
      chmodSync(cli, 0o755)
      resolve({ cli, close: () => server.close() })
    })
  })
}
