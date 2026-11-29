// Makes Kliv's logo from the cursor itself: the same shader that draws Kliv's cursor on the screen (ask-blob.ts),
// drawn big. Run with Electron: `npx electron scripts/make-icons.mjs`. Writes resources/:
//   logo.png        the cursor alone, 512 px (Settings window)
//   icon-1024.png   the cursor on the app plate, 1024 px (turned into icon.icns by the same run)
//   tray.png, tray@2x.png   the cursor alone for the menu bar, 18 and 36 px
import { app, BrowserWindow } from 'electron'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'resources')
const blob = readFileSync(path.join(root, 'src/renderer/src/kliv/ask-blob.ts'), 'utf8')
const VERTEX = /const VERTEX = '([^']+)'/.exec(blob)[1]
const FRAGMENT = /const FRAGMENT = `([\s\S]+?)`/.exec(blob)[1]

// The arrow's own box, in its points (ask-blob.ts arrow()): about 22 wide and 35 tall, drawn from (2, 3), times 1.25.
const page = `<!doctype html><body><script>
const VERTEX = ${JSON.stringify(VERTEX)}
const FRAGMENT = ${JSON.stringify(FRAGMENT)}
function cursor(size, height) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(a)
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  const grow = height / (35 * 1.25)
  const k = grow * 1.25
  const set = (name, ...v) => gl['uniform' + v.length + 'f'](gl.getUniformLocation(program, name), ...v)
  set('uSize', size, size); set('uDpr', 1); set('uBar', 0, 0); set('uHalf', 0, 0); set('uGrow', grow)
  set('uMelt', 0); set('uDrop', 0); set('uFlow', 2.4); set('uShift', 13 * k, 20.5 * k)
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return canvas
}
function plate(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const s = size / 1024, x = 100 * s, w = 824 * s, r = 185 * s
  const round = () => { g.beginPath(); g.roundRect(x, x, w, w, r) }
  g.save(); g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 28 * s; g.shadowOffsetY = 12 * s
  round(); const bg = g.createLinearGradient(0, x, 0, x + w)
  bg.addColorStop(0, '#2b2b31'); bg.addColorStop(1, '#141417'); g.fillStyle = bg; g.fill(); g.restore()
  round(); g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 3 * s; g.stroke()
  const glow = g.createRadialGradient(size * 0.5, size * 0.47, 0, size * 0.5, size * 0.47, w * 0.55)
  glow.addColorStop(0, 'rgba(255,120,70,0.20)'); glow.addColorStop(1, 'rgba(255,120,70,0)')
  round(); g.fillStyle = glow; g.fill()
  g.drawImage(cursor(size, 500 * s), 0, 0)
  return c
}
// The menu bar is too small for the soft shadow: the same arrow (its points from arrow()), drawn sharp.
function trayArrow(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const points = [[0, 0], [22, 21], [12.7, 21.6], [17.4, 32.2], [12, 34.6], [7.2, 23.6], [0, 30]]
  const scale = (size * 0.92) / 39
  g.translate((size - 26.4 * scale) / 2 + 2.2 * scale, (size - 39 * scale) / 2 + 2.2 * scale)
  g.scale(scale, scale)
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  const fill = g.createLinearGradient(0, 0, 18, 34)
  fill.addColorStop(0, '#ffd86b'); fill.addColorStop(0.45, '#ff9a38'); fill.addColorStop(1, '#ff5c4d')
  g.lineJoin = 'round'
  g.fillStyle = fill; g.strokeStyle = fill; g.lineWidth = 4.4
  g.stroke(); g.fill()
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.9
  g.stroke()
  return c
}
window.icons = {
  logo: cursor(512, 400).toDataURL('image/png'),
  tray: trayArrow(18).toDataURL('image/png'),
  tray2: trayArrow(36).toDataURL('image/png'),
  icon: plate(1024).toDataURL('image/png')
}
</script></body>`

app.dock?.hide()
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 64, height: 64 })
  await window.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`)
  const icons = await window.webContents.executeJavaScript('window.icons')
  mkdirSync(out, { recursive: true })
  const save = (name, url) => writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'))
  save('logo.png', icons.logo)
  save('icon-1024.png', icons.icon)
  save('tray.png', icons.tray)
  save('tray@2x.png', icons.tray2)
  const set = path.join(out, 'icon.iconset')
  rmSync(set, { recursive: true, force: true })
  mkdirSync(set)
  for (const size of [16, 32, 128, 256, 512]) {
    const one = path.join(out, 'icon-1024.png')
    execFileSync('sips', ['-z', String(size), String(size), one, '--out', path.join(set, `icon_${size}x${size}.png`)])
    execFileSync('sips', ['-z', String(size * 2), String(size * 2), one, '--out', path.join(set, `icon_${size}x${size}@2x.png`)])
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(out, 'icon.icns')])
  rmSync(set, { recursive: true })
  console.log('icons written to resources/')
  app.quit()
})
