#!/usr/bin/env node
// Builds Kliv.app from source, ad-hoc signed (no Apple account needed): dist/mac-arm64/Kliv.app
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const run = (cmd, args) => {
  console.log(`\n> ${cmd} ${args.join(' ')}`)
  const done = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' })
  if (done.status !== 0) {
    process.exit(done.status ?? 1)
  }
}

run('node', ['scripts/build-helpers.mjs'])
run('npx', ['electron-vite', 'build'])
run('npx', ['electron-builder', '--mac', 'dir', '--arm64'])
const app = path.join(root, 'dist', 'mac-arm64', 'Kliv.app')
run('codesign', ['--force', '--deep', '--sign', '-', app])
console.log(`\nKliv is ready: ${path.relative(root, app)}`)
