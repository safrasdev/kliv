import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startWire } from './wire'

describe("Kliv's answer channel", () => {
  it('takes an answer with the secret, from this Mac, and says no without it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kliv-wire-'))
    const got: { ask: number | null; from: string; text: string }[] = []
    const wire = await startWire(dir, (say) => {
      got.push(say)
      return true
    })
    const port = readFileSync(join(dir, 'port'), 'utf8').trim()
    const token = readFileSync(join(dir, 'token'), 'utf8').trim()
    expect(statSync(join(dir, 'token')).mode & 0o777).toBe(0o600)
    const url = `http://127.0.0.1:${port}/say?ask=3&from=Max`
    const bad = await fetch(url, { method: 'POST', body: 'hi', headers: { Authorization: 'Bearer nope' } })
    expect(bad.status).toBe(401)
    const ok = await fetch(url, { method: 'POST', body: 'Done [[1,2,3,4]]', headers: { Authorization: `Bearer ${token}` } })
    expect(ok.status).toBe(200)
    expect(got).toEqual([{ ask: 3, from: 'Max', text: 'Done [[1,2,3,4]]' }])
    wire.close()
  })

  it('installs the kliv command, runnable', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kliv-wire-'))
    const wire = await startWire(dir, () => true)
    expect(statSync(wire.cli).mode & 0o111).not.toBe(0)
    expect(readFileSync(wire.cli, 'utf8')).toMatch(/^#!\/bin\/sh/)
    wire.close()
  })
})
