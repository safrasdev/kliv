import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const cjs = { format: 'cjs' as const, entryFileNames: '[name].js' }

export default defineConfig({
  main: {
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') }, output: cjs } }
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: { kliv: resolve('src/preload/kliv.ts'), settings: resolve('src/preload/settings.ts') },
        output: cjs
      }
    }
  },
  renderer: {
    root: resolve('src/renderer'),
    build: {
      rollupOptions: {
        input: { kliv: resolve('src/renderer/kliv.html'), settings: resolve('src/renderer/settings.html') }
      }
    }
  }
})
