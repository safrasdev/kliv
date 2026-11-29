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
// Ad hoc by default (anyone can build). Set KLIV_SIGN_IDENTITY to your own signing identity to keep macOS's
// Screen Recording and Accessibility grants across rebuilds: an ad hoc app is a new app to macOS each build.
const identity = process.env.KLIV_SIGN_IDENTITY || '-'
const helper = path.join(app, 'Contents', 'Resources', 'Kliv Cursor.app')
run('codesign', ['--force', '--timestamp=none', '--sign', identity, helper])
run('codesign', ['--force', '--deep', '--timestamp=none', '--sign', identity, app])
console.log(`\nKliv is ready: ${path.relative(root, app)}`)
