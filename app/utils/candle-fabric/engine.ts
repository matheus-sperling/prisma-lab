// Tecido holográfico com gráficos de candles atrás do app, em WebGL2 puro (sem three.js).
// O mouse move a luz e afunda o tecido; sem mouse, a luz orbita sozinha. Pausa com a aba oculta,
// baixa a resolução em máquinas lentas e, sem WebGL2, sai de cena e deixa o fundo sólido do body.
import { QUALITY, bufferSize, intensityFor, nextQuality, orbitLight, pressStrength, stepToward, toFabricSpace } from './model'
import type { CandleFabricMood, Point } from './model'
import { FRAGMENT, UNIFORMS, VERTEX } from './shader'

const LIGHT_TAU = 0.45
const INTENSITY_TAU = 0.6
const WINDOW_MS = 2000

type Uniform = typeof UNIFORMS[number]
type Listener = [EventTarget, string, EventListener, AddEventListenerOptions?]

export class CandleFabric {
  readonly canvas: HTMLCanvasElement
  enabled = true
  private reduced: boolean
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private uniforms = {} as Record<Uniform, WebGLUniformLocation | null>
  private listeners: Listener[] = []
  private frame = 0
  private lost = false
  private disposed = false
  private level = 0
  private window = { start: 0, frames: 0, total: 0 }
  private intensity: number
  private target: number
  private time = 7
  private last = 0
  private lastDraw = 0
  private cssHeight = 0
  private mouse: Point | null = null
  private light: Point = orbitLight(7)
  private pointer: { x: number; y: number; stamp: number } | null = null
  private speed = 0
  private press = { x: 0, y: 0, strength: 0 }

  constructor({ mood = 'app', reduced = false }: { mood?: CandleFabricMood; reduced?: boolean } = {}) {
    this.reduced = reduced
    this.intensity = this.target = intensityFor(mood)
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'candle-fabric'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.dataset.mood = mood
    try {
      this.build()
    }
    catch (error) {
      console.warn('Fundo animado desativado:', error)
      this.enabled = false
      return
    }
    this.listeners = [
      [window, 'pointermove', e => this.move(e as PointerEvent), { passive: true, capture: true }],
      [document, 'pointerout', (e) => { if (!(e as PointerEvent).relatedTarget) this.mouse = this.pointer = null }, { passive: true }],
      [window, 'blur', () => { this.mouse = this.pointer = null }],
      [window, 'resize', () => this.resize()],
      [document, 'visibilitychange', () => { if (document.hidden) this.stop(); else this.request() }],
      [this.canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.stop(); this.canvas.hidden = true }],
      [this.canvas, 'webglcontextrestored', () => {
        try { this.build(); this.lost = false; this.canvas.hidden = false; this.resize() }
        catch { /* continua sem fundo animado */ }
      }],
    ]
    for (const [target, type, handler, options] of this.listeners) target.addEventListener(type, handler, options)
  }

  private build() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
    if (!gl) throw new Error('WebGL2 indisponível')
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const program = gl.createProgram()!
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program')
    this.program = program
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    this.uniforms = Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(program, name)])) as Record<Uniform, WebGLUniformLocation | null>
    gl.bindVertexArray(null)
  }

  private move(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    this.mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }
    const previous = this.pointer
    const now = e.timeStamp
    if (previous) {
      const seconds = Math.max(now - previous.stamp, 4) / 1000
      this.speed += (Math.hypot(e.clientX - previous.x, e.clientY - previous.y) / seconds - this.speed) * 0.35
    }
    this.pointer = { x: e.clientX, y: e.clientY, stamp: now }
  }

  // Primeiro filho do contêiner, abaixo de todas as outras camadas.
  attach(parent: HTMLElement) {
    if (!this.enabled) return this
    parent.prepend(this.canvas)
    this.resize()
    return this
  }

  get state() {
    if (!this.enabled || this.lost) return 'off'
    if (this.reduced) return 'static'
    return document.hidden ? 'paused' : 'running'
  }

  setMood(mood: CandleFabricMood, { instant = false } = {}) {
    if (!this.enabled) return
    this.target = intensityFor(mood)
    this.canvas.dataset.mood = mood
    if (instant || this.reduced) this.intensity = this.target
    if (this.reduced) this.draw()
  }

  setReduced(reduced: boolean) {
    if (!this.enabled || reduced === this.reduced) return
    this.reduced = reduced
    if (reduced) { this.stop(); this.intensity = this.target; this.draw() }
    else this.request()
    this.canvas.dataset.state = this.state
  }

  private resize() {
    if (!this.enabled || this.lost) return
    const width = innerWidth
    const height = innerHeight
    if (!width || !height) return
    const quality = QUALITY[this.level]!
    const size = bufferSize(width, height, devicePixelRatio, quality.scale, quality.maxPixels)
    if (this.canvas.width !== size.width || this.canvas.height !== size.height) {
      this.canvas.width = size.width
      this.canvas.height = size.height
    }
    this.cssHeight = height
    this.canvas.dataset.quality = String(this.level)
    this.canvas.dataset.state = this.state
    // Um canvas redimensionado é limpo: pinta de novo na hora, mesmo pausado.
    this.draw()
    this.request()
  }

  private request() {
    if (!this.enabled || this.reduced || this.frame || this.lost || this.disposed || document.hidden) return
    this.last = 0
    this.canvas.dataset.state = this.state
    this.frame = requestAnimationFrame(this.tick)
  }

  private stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.canvas.dataset.state = this.state
  }

  private tick = (now: number) => {
    this.frame = 0
    const elapsed = this.last ? now - this.last : 0
    this.last = now
    this.measure(now, elapsed)
    const dt = Math.min(elapsed / 1000, 1 / 20)
    this.time += dt
    const aim = this.mouse ?? orbitLight(this.time)
    this.light = { x: stepToward(this.light.x, aim.x, dt, LIGHT_TAU), y: stepToward(this.light.y, aim.y, dt, LIGHT_TAU) }
    this.intensity = stepToward(this.intensity, this.target, dt, INTENSITY_TAU)
    this.speed *= Math.exp(-dt * 6)
    this.press.strength = pressStrength(this.press.strength, this.pointer ? this.speed : 0, dt)
    if (this.pointer) {
      const at = toFabricSpace(this.pointer.x, this.pointer.y, innerWidth, innerHeight)
      const follow = 1 - Math.exp(-dt / 0.06)
      if (this.press.strength < 0.01) Object.assign(this.press, at)
      this.press.x += (at.x - this.press.x) * follow
      this.press.y += (at.y - this.press.y) * follow
    }
    const interval = QUALITY[this.level]!.interval
    if (!interval || now - this.lastDraw >= interval - 2) { this.lastDraw = now; this.draw() }
    this.frame = requestAnimationFrame(this.tick)
  }

  // Ritmo de quadros em janelas de dois segundos; pausas longas (aba oculta, travadas) ficam de fora.
  private measure(now: number, elapsed: number) {
    const win = this.window
    if (!elapsed || elapsed > 250) { win.start = now; win.frames = 0; win.total = 0; return }
    win.frames++
    win.total += elapsed
    if (now - win.start < WINDOW_MS) return
    const level = nextQuality(this.level, win.total / win.frames)
    win.start = now; win.frames = 0; win.total = 0
    if (level !== this.level) { this.level = level; this.resize() }
  }

  private draw() {
    const gl = this.gl
    if (!gl || this.lost || this.disposed) return
    const u = this.uniforms
    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.uniform2f(u.uResolution, this.canvas.width, this.canvas.height)
    gl.uniform1f(u.uCssHeight, this.cssHeight || innerHeight)
    gl.uniform1f(u.uTime, this.time)
    gl.uniform2f(u.uLight, this.light.x, this.light.y)
    gl.uniform3f(u.uPress, this.press.x, this.press.y, this.press.strength)
    gl.uniform1f(u.uIntensity, this.intensity)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
    // Primeiro quadro pronto: o CSS faz o canvas surgir sem piscar vazio.
    if (!this.canvas.dataset.ready) this.canvas.dataset.ready = 'true'
  }

  dispose() {
    this.disposed = true
    this.stop()
    for (const [target, type, handler, options] of this.listeners) target.removeEventListener(type, handler, options)
    this.listeners = []
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
