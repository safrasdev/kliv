import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCAN = resolve(__dirname, '../scripts/leak-scan.mjs')

function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'kliv-scan-'))
  execFileSync('git', ['init', '-q'], { cwd: dir })
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(dir, name), text)
  }
  return dir
}

function scan(dir: string, deny: string, ...more: string[]): { code: number | null; out: string } {
  const list = join(dir, '..', `deny-${Date.now()}-${Math.random()}.txt`)
  writeFileSync(list, deny)
  const run = spawnSync('node', [SCAN, list, ...more], { cwd: dir, encoding: 'utf8' })
  return { code: run.status, out: run.stdout + run.stderr }
}

describe('leak scan', () => {
  it('fails on a deny word anywhere, any case, and names the place', () => {
    const dir = repo({ 'a.ts': 'const x = 1\n// made for ACMEshop\n' })
    const { code, out } = scan(dir, 'acmeshop\n')
    expect(code).toBe(1)
    expect(out).toContain('a.ts:2')
  })

  it('passes a clean tree', () => {
    const dir = repo({ 'a.ts': 'const x = 1\n' })
    expect(scan(dir, '# note\nacmeshop\n').code).toBe(0)
  })

  it('matches "=" words only as whole words with the same case', () => {
    const dir = repo({ 'a.ts': 'baffled(zorkish, zork)\n' })
    expect(scan(dir, '=QQX\n=Zork\n').code).toBe(0)
    const bad = repo({ 'b.ts': 'built for Zork.\n' })
    expect(scan(bad, '=Zork\n').code).toBe(1)
  })

  it('checks a commit message file too', () => {
    const dir = repo({ 'a.ts': 'ok\n' })
    const message = join(dir, 'MSG')
    writeFileSync(message, 'fix: for acmeshop\n')
    expect(scan(dir, 'acmeshop\n', '--message', message).code).toBe(1)
  })

  it('passes when no deny list is set (other people building it)', () => {
    const dir = repo({ 'a.ts': 'anything\n' })
    const run = spawnSync('node', [SCAN, ''], { cwd: dir, encoding: 'utf8' })
    expect(run.status).toBe(0)
  })
})

describe('leak scan, before it leaves', () => {
  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t.invalid', ...args], { cwd: dir })

  it('checks what is staged, not only the file on disk', () => {
    const dir = repo({ 'a.ts': 'for acmeshop\n' })
    git(dir, 'add', 'a.ts')
    writeFileSync(join(dir, 'a.ts'), 'clean now\n')
    expect(scan(dir, 'acmeshop\n', '--staged').code).toBe(1)
  })

  it('checks the committer too', () => {
    const dir = repo({ 'a.ts': 'ok\n' })
    const list = join(dir, '..', `deny-c-${Date.now()}.txt`)
    writeFileSync(list, 'acmeshop\n')
    const run = spawnSync('node', [SCAN, list], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GIT_COMMITTER_NAME: 'Acmeshop Person', GIT_COMMITTER_EMAIL: 'x@y.invalid' }
    })
    expect(run.status).toBe(1)
  })

  it('checks the whole history before a push, even what was fixed later', () => {
    const dir = repo({ 'a.ts': 'for acmeshop\n' })
    git(dir, 'add', 'a.ts')
    git(dir, 'commit', '-qm', 'one', '--no-verify')
    writeFileSync(join(dir, 'a.ts'), 'clean now\n')
    git(dir, 'commit', '-qam', 'two', '--no-verify')
    expect(scan(dir, 'acmeshop\n').code).toBe(0)
    expect(scan(dir, 'acmeshop\n', '--history').code).toBe(1)
  })

  it('checks the time zone the commits carry', () => {
    const dir = repo({ 'a.ts': 'ok\n' })
    git(dir, 'add', 'a.ts')
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t.invalid', 'commit', '-qm', 'one', '--no-verify'], {
      cwd: dir,
      env: { ...process.env, GIT_AUTHOR_DATE: '2026-01-01T10:00:00+0530', GIT_COMMITTER_DATE: '2026-01-01T10:00:00+0530' }
    })
    expect(scan(dir, '=+0530\n', '--history').code).toBe(1)
  })
})

describe('leak scan, allowed phrases', () => {
  it('a "!" line allows that exact phrase, and the word stays blocked everywhere else', () => {
    const dir = repo({ 'README.md': 'git clone https://github.com/acmeshop/kliv\n', 'b.ts': 'made by acmeshop\n' })
    const { code, out } = scan(dir, 'acmeshop\n!github.com/acmeshop/kliv\n')
    expect(code).toBe(1)
    expect(out).toContain('b.ts:1')
    expect(out).not.toContain('README.md')
  })
})
