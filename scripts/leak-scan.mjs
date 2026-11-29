#!/usr/bin/env node
// Keeps private words out of the repo. Usage: leak-scan.mjs <deny-list> [--staged | --history | --message <file>]
// The deny list lives outside the repo (a committed list would leak what it guards). One word per line; "#" starts a
// note; a line starting with "!" is an allowed exact phrase; a line starting with "=" matches only as a whole word with the same case, any other line matches anywhere in
// any case. No list given: nothing to check (anyone else building Kliv).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const [listPath, ...rest] = process.argv.slice(2)
if (!listPath || !existsSync(listPath)) {
  process.exit(0)
}

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const entries = readFileSync(listPath, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
// "!" lines are exact phrases that may appear (e.g. the repository's own address); everything else stays blocked.
const allowed = entries.filter((line) => line.startsWith('!')).map((line) => line.slice(1).toLowerCase())
const rules = entries
  .filter((line) => !line.startsWith('!'))
  .map((line) =>
    line.startsWith('=')
      ? new RegExp(`(?<![A-Za-z0-9_])${escape(line.slice(1))}(?![A-Za-z0-9_])`)
      : new RegExp(escape(line), 'i')
  )

const found = []
function withoutAllowed(line) {
  let out = line
  for (const phrase of allowed) {
    let at = out.toLowerCase().indexOf(phrase)
    while (at >= 0) {
      out = out.slice(0, at) + ' '.repeat(phrase.length) + out.slice(at + phrase.length)
      at = out.toLowerCase().indexOf(phrase)
    }
  }
  return out
}

function check(name, text) {
  text.split('\n').forEach((raw, index) => {
    const line = withoutAllowed(raw)
    if (rules.some((rule) => rule.test(line))) {
      found.push(`${name}:${index + 1}`)
    }
  })
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
const textOf = (data) => (data.includes(0) ? null : data.toString('utf8'))

const messageAt = rest.indexOf('--message')
if (messageAt >= 0) {
  check('commit message', readFileSync(rest[messageAt + 1], 'utf8'))
} else if (rest.includes('--history')) {
  // Before a push: every commit ever made, with who made it, when (time zone too) and why.
  check('history', git('log', '--all', '-p', '--date=raw', '--format=commit %H%nauthor %an <%ae> %ad%ncommitter %cn <%ce> %cd%n%B'))
} else if (rest.includes('--staged')) {
  // Before a commit: what is staged is what gets committed, whatever the file on disk says now.
  const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean)
  for (const file of files) {
    const text = textOf(execFileSync('git', ['show', `:${file}`], { maxBuffer: 256 * 1024 * 1024 }))
    if (text !== null) {
      check(file, text)
    }
  }
} else {
  const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean)
  for (const file of files) {
    const text = existsSync(file) ? textOf(readFileSync(file)) : null
    if (text !== null) {
      check(file, text)
    }
  }
}
if (messageAt < 0 && !rest.includes('--history')) {
  check('author', git('var', 'GIT_AUTHOR_IDENT'))
  check('committer', git('var', 'GIT_COMMITTER_IDENT'))
}

if (found.length > 0) {
  console.error(`Private words found (see the deny list):\n${found.join('\n')}`)
  if (found.some((place) => place.startsWith('author') || place.startsWith('committer'))) {
    console.error('Your name, email or time zone is in the commit itself: commit as "TZ=UTC git commit ...".')
  }
  process.exit(1)
}
