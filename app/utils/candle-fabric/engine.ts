// Tecido holográfico com gráficos de candles atrás do app, em WebGL2 puro (sem three.js).
// O mouse move a luz e acende uma mira de gráfico; sem mouse, a luz orbita sozinha. Pausa com a aba oculta,
// baixa a resolução em máquinas lentas e, sem WebGL2, sai de cena e deixa o fundo sólido do body.
// Um elemento acompanhado (`track`) vira um objeto sobre o pano: projeta sombra, afunda as dobras
// em volta e, com o mouse em cima, sobe, inclina e espalha uma onda pelo tecido.
import { QUALITY, SURGE_EVENT, SURGE_SECONDS, boxToFabric, bufferSize, hasSpotlight, intensityFor, isInside, nextQuality, orbitLight, cursorGlow, revealAge, stepToward, surgeLevel, tiltToward, toFabricSpace } from './model'
import type { CandleFabricMood, Point } from './model'
import { FRAGMENT, UNIFORMS, VERTEX } from './shader'

const LIGHT_TAU = 0.45
const INTENSITY_TAU = 0.6
const WINDOW_MS = 2000
const HOVER_TAU = 0.22
const TILT_TAU = 0.18
const PRESENCE_TAU = 0.5
const SURGE_LIGHT_TAU = 0.16
const AUTO_REVEAL_SECONDS = 1.2 // telas de toque (sem hover) ganham cor sozinhas logo depois de abrir
const RIPPLE_SECONDS = 3 // o relevo da onda some em ~3 s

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
  // Tamanho do canvas em pixels CSS. Não é innerWidth: com barra de rolagem o fundo fixo é mais
  // estreito que a janela, e a mira do mouse e o cartão sairiam deslocados.
  private cssWidth = 0
  private cssHeight = 0
  private observer: ResizeObserver | null = null
  private mouse: Point | null = null
  private light: Point = orbitLight(7)
  private pointer: Point | null = null
  private cursor: Point = { x: 0, y: 0 }
  private glow = 0
  private focus: HTMLElement | null = null
  private card = { x: 0, y: 0, halfWidth: 0, halfHeight: 0 }
  private presence = 0
  private hover = 0
  private tilt: Point = { x: 0, y: 0 }
  private inside = false
  private rippleStart = -Infinity
  private surgeStart = -Infinity
  private revealStart: number | null = null
  private readonly bornAt: number
  private readonly noHover: boolean
  private surgeAim: Point = { x: 0.5, y: 0.5 }
  private cardVars = ''
  private spot: boolean

  constructor({ mood = 'app', reduced = false }: { mood?: CandleFabricMood; reduced?: boolean } = {}) {
    this.reduced = reduced
    this.intensity = this.target = intensityFor(mood)
    this.spot = hasSpotlight(mood)
    this.bornAt = this.time
    this.noHover = window.matchMedia('(hover: none)').matches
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
      [window, SURGE_EVENT, e => this.surge((e as CustomEvent<Point>).detail)],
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
    this.mouse = { x: e.clientX / this.viewWidth, y: e.clientY / this.viewHeight }
    this.pointer = { x: e.clientX, y: e.clientY }
  }

  // Primeiro filho do contêiner, abaixo de todas as outras camadas.
  attach(parent: HTMLElement) {
    if (!this.enabled) return this
    parent.prepend(this.canvas)
    // A barra de rolagem aparece e some sem disparar `resize` na janela.
    if (typeof ResizeObserver !== 'undefined') {
      this.observer?.disconnect()
      this.observer = new ResizeObserver(() => this.resize())
      this.observer.observe(this.canvas)
    }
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
    this.card = boxToFabric(box, this.viewWidth, this.viewHeight)
    const pointer = this.pointer
    const inside = !!pointer && isInside(box, pointer.x, pointer.y)
    if (inside && !this.inside) this.startRipple()
    else if (this.revealStart === null && this.noHover && this.time - this.bornAt > AUTO_REVEAL_SECONDS) this.startRipple()
    this.inside = inside
    const aim = inside && pointer ? tiltToward(box, pointer.x, pointer.y) : { x: 0, y: 0 }
    if (dt > 0) {
      this.hover = stepToward(this.hover, inside ? 1 : 0, dt, HOVER_TAU)
      this.tilt = { x: stepToward(this.tilt.x, aim.x, dt, TILT_TAU), y: stepToward(this.tilt.y, aim.y, dt, TILT_TAU) }
    }
    // A mesma luz do tecido, nas coordenadas do cartão: o vidro e a borda refletem o pano.
    const lightX = ((this.light.x * this.viewWidth - box.left) / box.width) * 100
    const lightY = ((this.light.y * this.viewHeight - box.top) / box.height) * 100
    // Direção da luz vista do centro do cartão, no referencial do conic-gradient (0° = cima, horário).
    const angle = Math.atan2(this.light.x * this.viewWidth - (box.left + box.width / 2), -(this.light.y * this.viewHeight - (box.top + box.height / 2))) * 180 / Math.PI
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

  // Onda que sai do cartão; a primeira também revela a cor da tela.
  private startRipple() {
    this.rippleStart = this.time
    if (this.revealStart === null) this.revealStart = this.time
  }

  // Onda de choque (Continuar com Google): a onda do cartão recomeça mais forte, o pano dá um
  // clarão e a luz corre até o ponto clicado (pixels CSS).
  surge(point: Point) {
    if (!this.enabled || this.reduced || !point) return
    this.startRipple()
    this.surgeStart = this.time
    this.surgeAim = { x: point.x / this.viewWidth, y: point.y / this.viewHeight }
    this.request()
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
    const width = this.canvas.clientWidth || innerWidth
    const height = this.canvas.clientHeight || innerHeight
    if (!width || !height) return
    const quality = QUALITY[this.level]!
    const size = bufferSize(width, height, devicePixelRatio, quality.scale, quality.maxPixels)
    if (this.canvas.width !== size.width || this.canvas.height !== size.height) {
      this.canvas.width = size.width
      this.canvas.height = size.height
    }
    this.cssWidth = width
    this.cssHeight = height
    this.syncCard(0)
    this.canvas.dataset.quality = String(this.level)
    this.canvas.dataset.state = this.state
    // Um canvas redimensionado é limpo: pinta de novo na hora, mesmo pausado.
    this.draw()
    this.request()
  }

  private get viewWidth() { return this.cssWidth || innerWidth }
  private get viewHeight() { return this.cssHeight || innerHeight }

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
    const surging = this.time - this.surgeStart < SURGE_SECONDS
    const aim = surging ? this.surgeAim : (this.spot && this.mouse) || orbitLight(this.time)
    const lightTau = surging ? SURGE_LIGHT_TAU : LIGHT_TAU
    this.light = { x: stepToward(this.light.x, aim.x, dt, lightTau), y: stepToward(this.light.y, aim.y, dt, lightTau) }
    this.intensity = stepToward(this.intensity, this.target, dt, INTENSITY_TAU)
    this.glow = cursorGlow(this.glow, !!this.pointer, dt)
    if (this.pointer) this.cursor = toFabricSpace(this.pointer.x, this.pointer.y, this.viewWidth, this.viewHeight)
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
    const surge = surgeLevel(this.time - this.surgeStart)
    gl.uniform1f(u.uIntensity, this.intensity + 0.45 * surge)
    gl.uniform1f(u.uSurge, surge)
    gl.uniform1f(u.uSpot, this.spot ? 1 : 0)
    const age = this.time - this.rippleStart
    gl.uniform4f(u.uCard, this.card.x, this.card.y, this.card.halfWidth, this.card.halfHeight)
    gl.uniform3f(u.uCardState, this.presence, this.hover, age < RIPPLE_SECONDS ? age : -1)
    gl.uniform1f(u.uReveal, revealAge(this.spot && !this.reduced, this.revealStart, this.time))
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
    this.observer?.disconnect()
    this.observer = null
    if (this.focus) this.clearCardVars(this.focus)
    this.focus = null
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
