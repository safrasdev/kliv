#!/usr/bin/env node
// Builds Kliv's two native macOS helpers, ad-hoc signed (no Apple team needed):
//   native/kliv-screen/main.swift  ->  native/kliv-screen/.build/kliv-screen
//   native/kliv-helper (SwiftPM)   ->  native/kliv-helper/.build/Kliv Cursor.app   (bundle id dev.kliv.cursor)
// The app bundle is adapted from Orca's computer-use helper (MIT). Packaging copies "Kliv Cursor.app" into
// Kliv.app/Contents/Resources, where src/main/computer/macos-native/macos-native-provider-paths.ts looks for it.
// Usage: node scripts/build-helpers.mjs [--universal] [--only screen|helper]
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const argv = process.argv.slice(2)
const universal = argv.includes('--universal')
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null
const hostTriple = process.arch === 'arm64' ? 'arm64-apple-macosx' : 'x86_64-apple-macosx'
const triples = universal ? ['arm64-apple-macosx', 'x86_64-apple-macosx'] : [hostTriple]

// Paths of this checkout become "." in what the compiler writes, and debug info stays out.
const NO_MACHINE_PATHS = ['-file-prefix-map', `${root}=.`, '-debug-prefix-map', `${root}=.`, '-gnone']
const HELPER_BUNDLE_ID = 'dev.kliv.cursor'
const HELPER_NAME = 'Kliv Cursor'
const HELPER_EXECUTABLE = 'kliv-helper'
const SCREEN_ID = 'dev.kliv.screen'

if (process.platform !== 'darwin') {
  console.log('build-helpers: not macOS, nothing to build')
  process.exit(0)
}

if (!only || only === 'screen') {
  buildScreen()
}
if (!only || only === 'helper') {
  buildHelperApp()
}

function buildScreen() {
  const source = path.join(root, 'native', 'kliv-screen', 'main.swift')
  const output = path.join(root, 'native', 'kliv-screen', '.build', 'kliv-screen')
  const work = mkdtempSync(path.join(tmpdir(), 'kliv-screen-'))
  try {
    const built = triples.map((triple) => {
      const out = path.join(work, `kliv-screen-${triple}`)
      run('swiftc', ['-O', ...NO_MACHINE_PATHS, source, '-target', `${triple}11.0`, '-o', out])
      return out
    })
    mkdirSync(path.dirname(output), { recursive: true })
    if (built.length === 1) {
      copyFileSync(built[0], output)
    } else {
      run('lipo', ['-create', ...built, '-output', output])
    }
    chmodSync(output, 0o755)
    run('codesign', ['--force', '--sign', '-', '--identifier', SCREEN_ID, output])
    console.log(`build-helpers: ${path.relative(root, output)}`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

function buildHelperApp() {
  const packagePath = path.join(root, 'native', 'kliv-helper')
  const buildDir = path.join(packagePath, '.build')
  const built = triples.map((triple) => {
    // The native build system keeps the .build/<triple>/release layout this reads.
    run('swift', [
      'build',
      '-c',
      'release',
      '--package-path',
      packagePath,
      '--triple',
      triple,
      '--build-system',
      'native',
      '--product',
      HELPER_EXECUTABLE,
      // No path of the machine that built it inside the program (file names in messages and debug info).
      ...NO_MACHINE_PATHS.flatMap((flag) => ['-Xswiftc', flag])
    ])
    return path.join(buildDir, triple, 'release', HELPER_EXECUTABLE)
  })

  const appPath = path.join(buildDir, `${HELPER_NAME}.app`)
  const executable = path.join(appPath, 'Contents', 'MacOS', HELPER_EXECUTABLE)
  rmSync(appPath, { recursive: true, force: true })
  mkdirSync(path.dirname(executable), { recursive: true })
  mkdirSync(path.join(appPath, 'Contents', 'Resources'), { recursive: true })
  if (built.length === 1) {
    copyFileSync(built[0], executable)
  } else {
    run('lipo', ['-create', ...built, '-output', executable])
  }
  chmodSync(executable, 0o755)
  writeFileSync(path.join(appPath, 'Contents', 'Info.plist'), infoPlist(), 'utf8')
  // Ad-hoc: the signature's identifier comes from CFBundleIdentifier. The helper checks its caller's signature
  // the same way (see TrustedKlivApplication.swift), so no Apple team is involved anywhere.
  run('codesign', ['--force', '--deep', '--sign', '-', appPath])
  run('codesign', ['--verify', '--strict', appPath])
  console.log(`build-helpers: ${path.relative(root, appPath)}`)
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.signal) {
    process.kill(process.pid, result.signal)
  }
  if (result.status !== 0) {
    console.error(`build-helpers: ${command} failed`)
    process.exit(result.status ?? 1)
  }
}

function infoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>${HELPER_EXECUTABLE}</string>
  <key>CFBundleIdentifier</key>
  <string>${HELPER_BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${HELPER_NAME}</string>
  <key>CFBundleDisplayName</key>
  <string>${HELPER_NAME}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSAccessibilityUsageDescription</key>
  <string>Kliv Cursor needs Accessibility permission to read and use app windows when you ask Kliv to show you how.</string>
  <key>NSScreenCaptureUsageDescription</key>
  <string>Kliv Cursor needs Screen Recording permission to see app windows when you ask Kliv to show you how.</string>
</dict>
</plist>
`
}
