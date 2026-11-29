// The cursor and the ask bar as one liquid shape: an arrow filled with flowing colour, and a pearl bar that pours out of
// it. Drawn by one small WebGL canvas that travels with the cursor; nothing is drawn when nothing moves.

export const BLOB_WIDTH = 900
export const BLOB_HEIGHT = 300
/** The shadow is gone this far out. */
const SHADE = 64

const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

const FRAGMENT = `precision highp float;
uniform vec2 uSize;   // canvas pixels
uniform float uDpr;
uniform vec2 uBar;    // middle of the bar, from the cursor
uniform vec2 uHalf;   // half its width and height; nothing under one pixel
uniform float uGrow;  // the arrow, 0 to 1
uniform float uMelt;  // how far apart two shapes still melt together
uniform float uDrop;  // the drop between them while it pours
uniform float uFlow;
uniform vec2 uShift;  // the canvas's middle, from the cursor

float melt(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float bar(vec2 p) {
  float r = min(min(uHalf.x, uHalf.y), 25.0);
  vec2 q = abs(p - uBar) - uHalf + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float side(vec2 p, vec2 a, vec2 b, inout float inside) {
  vec2 e = b - a, w = p - a;
  vec2 d = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
  bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
  if (all(c) || all(not(c))) inside = -inside;
  return dot(d, d);
}
float arrow(vec2 p) {
  float k = max(uGrow, 0.01) * 1.25;
  p = p / k - vec2(2.0, 3.0);
  float s = 1.0;
  vec2 a = vec2(0.0), b = vec2(0.0, 30.0), c = vec2(7.2, 23.6), d = vec2(12.0, 34.6);
  vec2 e = vec2(17.4, 32.2), f = vec2(12.7, 21.6), g = vec2(22.0, 21.0);
  float m = side(p, b, a, s);
  m = min(m, side(p, a, g, s));
  m = min(m, side(p, g, f, s));
  m = min(m, side(p, f, e, s));
  m = min(m, side(p, e, d, s));
  m = min(m, side(p, d, c, s));
  m = min(m, side(p, c, b, s));
  return (s * sqrt(m) - 2.2) * k;
}
float shape(vec2 p) {
  float d = arrow(p);
  if (uHalf.x < 1.0) return d;
  d = melt(d, bar(p), uMelt);
  if (uDrop < 0.5) return d;
  vec2 m = vec2(clamp(uBar.x - sign(uBar.x) * uHalf.x, -60.0, 60.0) * 0.6, uBar.y * 0.55);
  return melt(d, length(p - m) - uDrop, uMelt);
}
float wave(vec2 p) {
  return sin(p.x * 1.3 + uFlow * 0.9 + sin(p.y * 1.1 - uFlow * 0.6) * 1.4) * 0.5 + 0.5;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x - uSize.x * 0.5, uSize.y * 0.5 - gl_FragCoord.y) / uDpr + uShift;
  float d = shape(p);
  float soft = 0.6 / uDpr * 1.6;
  float body = smoothstep(soft, -soft, d);
  // Bigger than a cursor (the Kliv page's logo) the shadow, the rim and the colours grow with it.
  float big = max(1.0, uGrow * 0.6);
  float shadow = exp(-max(shape(p - vec2(0.0, 7.0) * big), 0.0) * 0.12 / max(1.0, uGrow * 0.5)) * 0.34 * (1.0 - body) * min(uGrow, 1.0);
  float edge = exp(-max(-d, 0.0) * 0.28 / max(1.0, uGrow * 0.35));
  vec2 q = p / max(1.0, uGrow * 0.55);
  float u = wave(q * 0.075), w = wave(q.yx * 0.06 + 3.0);
  vec3 fill = mix(vec3(1.0, 0.36, 0.3), vec3(1.0, 0.6, 0.22), u);
  fill = mix(fill, vec3(1.0, 0.84, 0.42), smoothstep(0.35, 0.95, w));
  fill = mix(fill, vec3(1.0, 0.56, 0.64), smoothstep(0.6, 1.0, u) * 0.6);
  fill += 0.35 * smoothstep(10.0, 0.0, length((q - vec2(7.0, 10.0)) * vec2(1.0, 0.5)));
  vec3 pearl = vec3(0.985, 0.975, 0.965) - 0.06 * smoothstep(-uHalf.y, uHalf.y, p.y - uBar.y);
  vec3 color = mix(pearl, fill, smoothstep(-2.4, -3.6, arrow(p)));
  color = mix(color, vec3(1.0), pow(edge, 2.5) * 0.6);
  gl_FragColor = vec4(color * body, body + shadow * (1.0 - body));
}`

export type BlobState = {
  bar: [number, number]
  half: [number, number]
  grow: number
  melt: number
  drop: number
  flow: number
  /** The canvas stands this far from the cursor. */
  shift?: [number, number]
}

/** resize takes a new size in points; without one it only follows the screen's scale. */
export type Blob = {
  draw: (state: BlobState) => void
  resize: (width?: number, height?: number) => void
}

export function createBlob(
  canvas: HTMLCanvasElement,
  width = BLOB_WIDTH,
  height = BLOB_HEIGHT
): Blob | null {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false })
  if (!gl) {
    return null
  }
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT]
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('[kliv]', gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  gl.clearColor(0, 0, 0, 0)
  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name)
  const [size, dpr, bar, half, grow, melt, drop, flow, shift] = [
    'uSize',
    'uDpr',
    'uBar',
    'uHalf',
    'uGrow',
    'uMelt',
    'uDrop',
    'uFlow',
    'uShift'
  ].map(at)
  let [wide, tall] = [width, height]
  const resize = (newWidth = wide, newHeight = tall): void => {
    ;[wide, tall] = [newWidth, newHeight]
    const scale = window.devicePixelRatio || 1
    canvas.width = wide * scale
    canvas.height = tall * scale
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(size, canvas.width, canvas.height)
    gl.uniform1f(dpr, scale)
  }
  resize()
  /** The box around the arrow and the bar; outside it there is nothing but see-through. */
  const around = (state: BlobState): void => {
    const scale = canvas.width / wide
    const [shiftX, shiftY] = state.shift ?? [0, 0]
    const arrow = 46 * Math.max(1, state.grow)
    const [barX, barY] = state.bar
    const [halfX, halfY] = state.half
    const isBar = halfX >= 1
    const left = Math.min(0, isBar ? barX - halfX : 0) - SHADE - shiftX + wide / 2
    const right = Math.max(arrow, isBar ? barX + halfX : 0) + SHADE - shiftX + wide / 2
    const top = Math.min(0, isBar ? barY - halfY : 0) - SHADE - shiftY + tall / 2
    const low = Math.max(arrow, isBar ? barY + halfY : 0) + SHADE - shiftY + tall / 2
    const x = Math.floor(left * scale)
    const y = Math.floor(canvas.height - low * scale)
    gl.scissor(x, y, Math.ceil((right - left) * scale), Math.ceil((low - top) * scale))
  }
  return {
    resize,
    draw(state) {
      gl.disable(gl.SCISSOR_TEST)
      gl.clear(gl.COLOR_BUFFER_BIT)
      around(state)
      gl.enable(gl.SCISSOR_TEST)
      gl.uniform2f(bar, ...state.bar)
      gl.uniform2f(half, ...state.half)
      gl.uniform1f(grow, state.grow)
      gl.uniform1f(melt, state.melt)
      gl.uniform1f(drop, state.drop)
      gl.uniform1f(flow, state.flow)
      gl.uniform2f(shift, ...(state.shift ?? [0, 0]))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  }
}
