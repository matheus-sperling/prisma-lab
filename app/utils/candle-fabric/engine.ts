// Tecido holográfico com gráficos de candles atrás do app, em WebGL2 puro (sem three.js).
// O mouse move a luz, deixa um rastro de veludo na trama e acende uma mira de gráfico; sem mouse, a luz orbita sozinha. Pausa com a aba oculta,
// baixa a resolução em máquinas lentas e, sem WebGL2, sai de cena e deixa o fundo sólido do body.
// Um elemento acompanhado (`track`) vira um objeto sobre o pano: projeta sombra, afunda as dobras
// em volta e, com o mouse em cima, sobe, inclina e espalha uma onda pelo tecido.
import { QUALITY, boxToFabric, bufferSize, hasSpotlight, intensityFor, isInside, nextQuality, orbitLight, brushStrength, cursorGlow, stepToward, trailSize, tiltToward, toFabricSpace } from './model'
import type { CandleFabricMood, Point } from './model'
import { FRAGMENT, UNIFORMS, VERTEX } from './shader'

const LIGHT_TAU = 0.45
const INTENSITY_TAU = 0.6
const WINDOW_MS = 2000
const HOVER_TAU = 0.22
const TILT_TAU = 0.18
const PRESENCE_TAU = 0.5
const RIPPLE_SECONDS = 4
const TRAIL_TAU = 1.6
const BRUSH_PX = 36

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
  private cursor: Point = { x: 0, y: 0 }
  private glow = 0
  // Rastro de veludo: um canvas 2D pequeno que vira textura do shader.
  private trail = document.createElement('canvas')
  private trailContext = this.trail.getContext('2d')
  private trailTexture: WebGLTexture | null = null
  private trailEnergy = 0
  private trailDirty = true
  private focus: HTMLElement | null = null
  private card = { x: 0, y: 0, halfWidth: 0, halfHeight: 0 }
  private presence = 0
  private hover = 0
  private tilt: Point = { x: 0, y: 0 }
  private inside = false
  private rippleStart = -Infinity
  private cardVars = ''
  private spot: boolean

  constructor({ mood = 'app', reduced = false }: { mood?: CandleFabricMood; reduced?: boolean } = {}) {
    this.reduced = reduced
    this.intensity = this.target = intensityFor(mood)
    this.spot = hasSpotlight(mood)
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
    this.trailTexture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.trailTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    this.trailDirty = true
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
      this.brush(previous, e.clientX, e.clientY)
    }
    this.pointer = { x: e.clientX, y: e.clientY, stamp: now }
  }

  // Uma pincelada do ponto anterior ao atual; a cor guarda a direção do movimento (y para cima).
  private brush(from: { x: number; y: number }, x: number, y: number) {
    const ctx = this.trailContext
    const dx = x - from.x, dy = y - from.y, length = Math.hypot(dx, dy)
    if (!ctx || this.reduced || !(length > 0.5)) return
    const strength = brushStrength(this.speed)
    if (strength < 0.02) return
    const k = this.trail.width / innerWidth
    const r = Math.round(255 * (0.5 + 0.5 * dx / length))
    const g = Math.round(255 * (0.5 - 0.5 * dy / length))
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineCap = 'round'
    ctx.lineWidth = BRUSH_PX * k
    ctx.strokeStyle = `rgba(${r}, ${g}, 0, ${strength.toFixed(3)})`
    ctx.beginPath()
    ctx.moveTo(from.x * k, from.y * k)
    ctx.lineTo(x * k, y * k)
    ctx.stroke()
    this.trailEnergy = Math.max(this.trailEnergy, strength)
    this.trailDirty = true
  }

  // O rastro esmaece sozinho; o resto de 8 bits que sobraria é apagado de vez.
  private fadeTrail(dt: number) {
    const ctx = this.trailContext
    if (!ctx || !(this.trailEnergy > 0) || !(dt > 0)) return
    const fade = 1 - Math.exp(-dt / TRAIL_TAU)
    this.trailEnergy *= 1 - fade
    if (this.trailEnergy < 0.01) {
      ctx.clearRect(0, 0, this.trail.width, this.trail.height)
      this.trailEnergy = 0
    }
    else {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = `rgba(0, 0, 0, ${fade.toFixed(4)})`
      ctx.fillRect(0, 0, this.trail.width, this.trail.height)
    }
    this.trailDirty = true
  }

  // Primeiro filho do contêiner, abaixo de todas as outras camadas.
  attach(parent: HTMLElement) {
    if (!this.enabled) return this
    parent.prepend(this.canvas)
    this.resize()
    return this
  }

  // O elemento que fica "sobre" o tecido (ex.: o cartão de login). Recebe as variáveis CSS
  // --fabric-light-x/y (posição da luz nele), --fabric-light-angle (direção da luz a partir do centro), --fabric-hover (0..1) e --fabric-tilt-x/y (-1..1).
  track(element: HTMLElement | null) {
    if (this.focus && this.focus !== element) this.clearCardVars(this.focus)
    this.focus = element
    this.presence = element && this.reduced ? 1 : this.presence
    this.syncCard(0)
    this.draw()
  }

  private clearCardVars(element: HTMLElement) {
    for (const name of ['--fabric-light-x', '--fabric-light-y', '--fabric-light-angle', '--fabric-hover', '--fabric-tilt-x', '--fabric-tilt-y']) element.style.removeProperty(name)
    this.cardVars = ''
  }

  private syncCard(dt: number) {
    const element = this.focus?.isConnected ? this.focus : null
    this.presence = dt > 0 ? stepToward(this.presence, element ? 1 : 0, dt, PRESENCE_TAU) : element ? Math.max(this.presence, this.reduced ? 1 : 0) : 0
    if (!element) { this.hover = 0; return }
    const box = element.getBoundingClientRect()
    if (!box.width || !box.height) return
    this.card = boxToFabric(box, innerWidth, innerHeight)
    const pointer = this.pointer
    const inside = !!pointer && isInside(box, pointer.x, pointer.y)
    if (inside && !this.inside) this.rippleStart = this.time
    this.inside = inside
    const aim = inside && pointer ? tiltToward(box, pointer.x, pointer.y) : { x: 0, y: 0 }
    if (dt > 0) {
      this.hover = stepToward(this.hover, inside ? 1 : 0, dt, HOVER_TAU)
      this.tilt = { x: stepToward(this.tilt.x, aim.x, dt, TILT_TAU), y: stepToward(this.tilt.y, aim.y, dt, TILT_TAU) }
    }
    // A mesma luz do tecido, nas coordenadas do cartão: o vidro e a borda refletem o pano.
    const lightX = ((this.light.x * innerWidth - box.left) / box.width) * 100
    const lightY = ((this.light.y * innerHeight - box.top) / box.height) * 100
    // Direção da luz vista do centro do cartão, no referencial do conic-gradient (0° = cima, horário).
    const angle = Math.atan2(this.light.x * innerWidth - (box.left + box.width / 2), -(this.light.y * innerHeight - (box.top + box.height / 2))) * 180 / Math.PI
    const vars = `${lightX.toFixed(1)}|${lightY.toFixed(1)}|${angle.toFixed(1)}|${this.hover.toFixed(3)}|${this.tilt.x.toFixed(3)}|${this.tilt.y.toFixed(3)}`
    if (vars === this.cardVars) return
    this.cardVars = vars
    const style = element.style
    style.setProperty('--fabric-light-x', `${lightX.toFixed(1)}%`)
    style.setProperty('--fabric-light-y', `${lightY.toFixed(1)}%`)
    style.setProperty('--fabric-light-angle', `${angle.toFixed(1)}deg`)
    style.setProperty('--fabric-hover', this.hover.toFixed(3))
    style.setProperty('--fabric-tilt-x', this.tilt.x.toFixed(3))
    style.setProperty('--fabric-tilt-y', this.tilt.y.toFixed(3))
  }

  get state() {
    if (!this.enabled || this.lost) return 'off'
    if (this.reduced) return 'static'
    return document.hidden ? 'paused' : 'running'
  }

  setMood(mood: CandleFabricMood, { instant = false } = {}) {
    if (!this.enabled) return
    this.target = intensityFor(mood)
    this.spot = hasSpotlight(mood)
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
    const trail = trailSize(width, height)
    if (this.trail.width !== trail.width || this.trail.height !== trail.height) {
      this.trail.width = trail.width
      this.trail.height = trail.height
      this.trailEnergy = 0
      this.trailDirty = true
    }
    this.syncCard(0)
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
    const aim = (this.spot && this.mouse) || orbitLight(this.time)
    this.light = { x: stepToward(this.light.x, aim.x, dt, LIGHT_TAU), y: stepToward(this.light.y, aim.y, dt, LIGHT_TAU) }
    this.intensity = stepToward(this.intensity, this.target, dt, INTENSITY_TAU)
    this.speed *= Math.exp(-dt * 6)
    this.glow = cursorGlow(this.glow, !!this.pointer, dt)
    if (this.pointer) this.cursor = toFabricSpace(this.pointer.x, this.pointer.y, innerWidth, innerHeight)
    this.fadeTrail(dt)
    this.syncCard(dt)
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
    gl.uniform3f(u.uCursor, this.cursor.x, this.cursor.y, this.reduced ? 0 : this.glow)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.trailTexture)
    if (this.trailDirty) {
      this.trailDirty = false
      // O canvas 2D tem y para baixo; a textura do shader, para cima.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.trail)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    }
    gl.uniform1i(u.uTrail, 0)
    gl.uniform1f(u.uIntensity, this.intensity)
    gl.uniform1f(u.uSpot, this.spot ? 1 : 0)
    const age = this.time - this.rippleStart
    gl.uniform4f(u.uCard, this.card.x, this.card.y, this.card.halfWidth, this.card.halfHeight)
    gl.uniform3f(u.uCardState, this.presence, this.hover, age < RIPPLE_SECONDS ? age : -1)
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
    if (this.focus) this.clearCardVars(this.focus)
    this.focus = null
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
