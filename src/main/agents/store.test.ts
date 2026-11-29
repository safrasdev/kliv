import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { connectedNamed, readConnected, writeConnected } from './store'

const file = () => join(mkdtempSync(join(tmpdir(), 'kliv-store-')), 'agents.json')
const max = { name: 'Max', kind: 'claude' as const, cwd: '/w', sessionId: 'abc' }

describe('connected agents', () => {
  it('keeps what was saved', () => {
    const at = file()
    writeConnected(at, [max])
    expect(readConnected(at)).toEqual([max])
  })
  it('is empty when nothing or something broken was saved', () => {
    expect(readConnected(file())).toEqual([])
    const at = file()
    writeFileSync(at, '{oops')
    expect(readConnected(at)).toEqual([])
    writeFileSync(at, JSON.stringify([{ name: '', kind: 'claude', cwd: '/w' }, { name: 'X', kind: 'gpt', cwd: '/w' }]))
    expect(readConnected(at)).toEqual([])
  })
  it('finds by name in any case, and never takes "kliv"', () => {
    expect(connectedNamed([max], 'max')).toEqual(max)
    expect(connectedNamed([{ ...max, name: 'Kliv' }], 'kliv')).toBeNull()
    expect(connectedNamed([max], 'bob')).toBeNull()
  })
})
