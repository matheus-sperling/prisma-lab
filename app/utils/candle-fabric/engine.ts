// Tecido holográfico com gráficos de candles atrás do app, em WebGL2 puro (sem three.js).
// O mouse move a luz e abre uma lente ASCII em volta do cursor; sem mouse, a luz orbita sozinha. Pausa com a aba oculta,
// baixa a resolução em máquinas lentas e, sem WebGL2, sai de cena e deixa o fundo sólido do body.
// Um elemento acompanhado (`acompanhar`) vira um objeto sobre o pano: projeta sombra, afunda as dobras
// em volta e, com o mouse em cima, sobe, inclina e espalha uma onda pelo tecido.
import { CARD_SETTLE_SECONDS, QUALITY_LEVELS, SHOCKWAVE_EVENT, SHOCKWAVE_SECONDS, addWave, boxToFabric, getBufferSize, createEmptyWaves, hasSpotlight, getIntensity, isInside, getNextQualityLevel, getOrbitingLight, getCursorGlow, getRevealAge, getWaveAges, approach, getShockwaveLevel, getTiltDirection, toFabricSpace, getCursorVelocity, isDeliberateEntry } from './model'
import type { FabricMode, Point } from './model'
import { waitForProgramLink } from '../shader-program'
import { FRAGMENT_SHADER_SOURCE, UNIFORM_NAMES, VERTEX_SHADER_SOURCE } from './shader'

const LIGHT_TAU = 0.45
const INTENSITY_TAU = 0.6
const WINDOW_MS = 2000
const HOVER_TAU = 0.22
const TILT_TAU = 0.18
const PRESENCE_TAU = 0.5
const SHOCKWAVE_LIGHT_TAU = 0.16
const AUTO_REVEAL_SECONDS = 1.2 // telas de toque (sem hover) ganham cor sozinhas logo depois de abrir

type UniformName = typeof UNIFORM_NAMES[number]
type Listener = [EventTarget, string, EventListener, AddEventListenerOptions?]

export class CandleFabric {
  readonly canvas: HTMLCanvasElement
  isActive = true
  private isReducedMotion: boolean
  private gl: WebGL2RenderingContext | null = null
  private program: WebGLProgram | null = null
  // O shader já compilou e o tecido pode desenhar.
  private isBuilt = false
  private vao: WebGLVertexArrayObject | null = null
  private uniforms = {} as Record<UniformName, WebGLUniformLocation | null>
  private listeners: Listener[] = []
  private frame = 0
  // Pausado: o contexto e o shader já existem, mas nada é desenhado quadro a quadro (a landing monta o
  // login cedo só para compilar o shader fora da rolagem; no Firefox isso trava a página por ~0,7 s).
  private isPaused: boolean
  private lost = false
  private discarded = false
  private level = 0
  private frameStats = { start: 0, keyframes: 0, total: 0 }
  private intensity: number
  private target: number
  private time = 7
  private last = 0
  private lastDrawAt = 0
  // Tamanho do canvas em pixels CSS. Não é innerWidth: com barra de rolagem o fundo fixo é mais
  // estreito que a janela, e a lente do mouse e o cartão sairiam deslocados.
  private cssWidth = 0
  private cssHeight = 0
  // Canto do canvas na janela. Fixo na tela (login, app) é sempre 0,0; no fim da landing o canvas
  // ocupa a própria seção do login e o mouse, o cartão e a onda são medidos a partir dele.
  private origin: Point = { x: 0, y: 0 }
  private observer: ResizeObserver | null = null
  private mouse: Point | null = null
  private light: Point = getOrbitingLight(7)
  private pointer: Point | null = null
  private cursor: Point = { x: 0, y: 0 }
  private cursorVelocity: Point = { x: 0, y: 0 }
  private glow = 0
  private focus: HTMLElement | null = null
  private card = { x: 0, y: 0, halfWidth: 0, halfHeight: 0 }
  private presence = 0
  private isHovering = 0
  private tilt: Point = { x: 0, y: 0 }
  private isPointerInside = false
  // Quando o mouse se mexeu e quando o cartão saiu do lugar pela última vez (no relógio do tecido):
  // só o mouse mexido sobre um cartão parado revela a tela (isDeliberateEntry).
  private lastPointerMoveTime = -Infinity
  private lastCardMoveTime: number
  private cardAnchor: Point | null = null
  private ripples = createEmptyWaves()
  private shockwaveRing = -1
  private shockwaveStart = -Infinity
  private revealStart: number | null = null
  private readonly bornAt: number
  private readonly withoutHover: boolean
  private shockwaveTarget: Point = { x: 0.5, y: 0.5 }
  private cardVariables = ''
  private spotlight: boolean

  constructor({ mode = 'app', isReducedMotion = false, isPaused = false }: { mode?: FabricMode; isReducedMotion?: boolean; isPaused?: boolean } = {}) {
    this.isReducedMotion = isReducedMotion
    this.isPaused = isPaused
    this.intensity = this.target = getIntensity(mode)
    this.spotlight = hasSpotlight(mode)
    this.bornAt = this.lastCardMoveTime = this.time
    this.withoutHover = window.matchMedia('(hover: none)').matches
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'candle-fabric'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.dataset.mode = mode
    try {
      this.build()
    }
    catch (error) {
      console.warn('Fundo animado desativado:', error)
      this.isActive = false
      return
    }
    this.listeners = [
      [window, 'pointermove', e => this.move(e as PointerEvent), { passive: true, capture: true }],
      [document, 'pointerout', (e) => { if (!(e as PointerEvent).relatedTarget) this.mouse = this.pointer = null }, { passive: true }],
      [window, 'blur', () => { this.mouse = this.pointer = null }],
      [window, 'resize', () => this.resize()],
      [window, SHOCKWAVE_EVENT, e => this.shockwave((e as CustomEvent<Point>).detail)],
      [document, 'visibilitychange', () => { if (document.hidden) this.stop(); else this.requestPaint() }],
      [this.canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.stop(); this.canvas.hidden = true }],
      [this.canvas, 'webglcontextrestored', () => {
        try { this.build(); this.lost = false; this.canvas.hidden = false }
        catch { /* continua sem fundo animado */ }
      }],
    ]
    for (const [target, type, handler, options] of this.listeners) target.addEventListener(type, handler, options)
  }

  /** Começa a compilar; o tecido só aparece em finishBuild, quando o shader fica pronto. */
  private build() {
    this.isBuilt = false
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
    if (!gl) throw new Error('WebGL2 indisponível')
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, source)
      gl.compileShader(s)
      return s
    }
    const program = gl.createProgram()!
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE))
    gl.linkProgram(program)
    this.program = program
    void waitForProgramLink(gl, program).then(() => {
      // Descartado, ou o contexto caiu e já há outro programa a caminho.
      if (this.discarded || this.lost || this.program !== program) return
      this.finishBuild(gl, program)
    })
  }

  private finishBuild(gl: WebGL2RenderingContext, program: WebGLProgram) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return
      const shaderLogs = (gl.getAttachedShaders(program) ?? []).map(shader => gl.getShaderInfoLog(shader))
      console.warn('Fundo animado desativado:', gl.getProgramInfoLog(program), ...shaderLogs)
      this.isActive = false
      this.canvas.hidden = true
      return
    }
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'aPosition')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    this.uniforms = Object.fromEntries(UNIFORM_NAMES.map(name => [name, gl.getUniformLocation(program, name)])) as Record<UniformName, WebGLUniformLocation | null>
    gl.bindVertexArray(null)
    this.isBuilt = true
    this.resize()
  }

  private move(e: PointerEvent) {
    // A lente segue o mouse no login e no fundo do app; a luz só segue o mouse no login (spotlight).
    if (e.pointerType !== 'mouse') return
    if (!this.pointer || this.pointer.x !== e.clientX || this.pointer.y !== e.clientY) this.lastPointerMoveTime = this.time
    this.mouse = { x: (e.clientX - this.origin.x) / this.viewWidth, y: (e.clientY - this.origin.y) / this.viewHeight }
    this.pointer = { x: e.clientX, y: e.clientY }
  }

  // Primeiro filho do contêiner, abaixo de todas as outras camadas.
  attach(parent: HTMLElement) {
    if (!this.isActive) return this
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
    if (this.focus && this.focus !== element) this.clearCardVariables(this.focus)
    this.focus = element
    this.presence = element && this.isReducedMotion ? 1 : this.presence
    this.syncCard(0)
    this.draw()
  }

  // Posição do contêiner do cartão, que anda com a rolagem mas não com a inclinação nem com o
  // hover (o cartão em si muda de caixa com o transform e pareceria nunca parar).
  private trackCardMotion(element: HTMLElement) {
    const anchorBox = (element.parentElement ?? element).getBoundingClientRect()
    const anchor = { x: anchorBox.left, y: anchorBox.top }
    const previous = this.cardAnchor
    if (previous && Math.abs(previous.x - anchor.x) + Math.abs(previous.y - anchor.y) > 0.5) this.lastCardMoveTime = this.time
    this.cardAnchor = anchor
  }

  private clearCardVariables(element: HTMLElement) {
    for (const name of ['--fabric-light-x', '--fabric-light-y', '--fabric-light-angle', '--fabric-hover', '--fabric-tilt-x', '--fabric-tilt-y']) element.style.removeProperty(name)
    this.cardVariables = ''
  }

  private syncCard(dt: number) {
    const element = this.focus?.isConnected ? this.focus : null
    this.presence = dt > 0 ? approach(this.presence, element ? 1 : 0, dt, PRESENCE_TAU) : element ? Math.max(this.presence, this.isReducedMotion ? 1 : 0) : 0
    if (!element) { this.isHovering = 0; return }
    const canvasBox = this.canvas.getBoundingClientRect()
    this.origin = { x: canvasBox.left, y: canvasBox.top }
    const box = element.getBoundingClientRect()
    if (!box.width || !box.height) return
    // Cartão nas coordenadas do canvas; o teste do mouse dentro dele segue na janela (box).
    const localBox = new DOMRect(box.left - this.origin.x, box.top - this.origin.y, box.width, box.height)
    this.card = boxToFabric(localBox, this.viewWidth, this.viewHeight)
    this.trackCardMotion(element)
    const pointer = this.pointer
    const isInsideCard = !!pointer && isInside(box, pointer.x, pointer.y)
    const cardIdleSeconds = this.time - this.lastCardMoveTime
    if (this.revealStart === null) {
      // Ainda preta: só o gesto de verdade revela (ou, no toque, o cartão parado depois de abrir).
      const isDeliberate = isDeliberateEntry({ isInsideCard, pointerIdleSeconds: this.time - this.lastPointerMoveTime, cardIdleSeconds })
      const isTouchReady = this.withoutHover && this.time - this.bornAt > AUTO_REVEAL_SECONDS && cardIdleSeconds >= CARD_SETTLE_SECONDS
      if (isDeliberate || isTouchReady) this.startWave()
    }
    else if (isInsideCard && !this.isPointerInside) this.startWave()
    this.isPointerInside = isInsideCard
    const crosshair = isInsideCard && pointer ? getTiltDirection(box, pointer.x, pointer.y) : { x: 0, y: 0 }
    if (dt > 0) {
      this.isHovering = approach(this.isHovering, isInsideCard ? 1 : 0, dt, HOVER_TAU)
      this.tilt = { x: approach(this.tilt.x, crosshair.x, dt, TILT_TAU), y: approach(this.tilt.y, crosshair.y, dt, TILT_TAU) }
    }
    // A mesma luz do tecido, nas coordenadas do cartão: o vidro e a borda refletem o pano.
    const lightX = ((this.light.x * this.viewWidth - localBox.left) / box.width) * 100
    const lightY = ((this.light.y * this.viewHeight - localBox.top) / box.height) * 100
    // Direção da luz vista do centro do cartão, no referencial do conic-gradient (0° = cima, horário).
    const angle = Math.atan2(this.light.x * this.viewWidth - (localBox.left + box.width / 2), -(this.light.y * this.viewHeight - (localBox.top + box.height / 2))) * 180 / Math.PI
    const variables = `${lightX.toFixed(1)}|${lightY.toFixed(1)}|${angle.toFixed(1)}|${this.isHovering.toFixed(3)}|${this.tilt.x.toFixed(3)}|${this.tilt.y.toFixed(3)}`
    if (variables === this.cardVariables) return
    this.cardVariables = variables
    const style = element.style
    style.setProperty('--fabric-light-x', `${lightX.toFixed(1)}%`)
    style.setProperty('--fabric-light-y', `${lightY.toFixed(1)}%`)
    style.setProperty('--fabric-light-angle', `${angle.toFixed(1)}deg`)
    style.setProperty('--fabric-hover', this.isHovering.toFixed(3))
    style.setProperty('--fabric-tilt-x', this.tilt.x.toFixed(3))
    style.setProperty('--fabric-tilt-y', this.tilt.y.toFixed(3))
  }

  // Onda que sai do cartão, somada às que ainda correm; a primeira também revela a cor da tela.
  private startWave(force = false) {
    const slot = addWave(this.ripples, this.time, force)
    if (this.revealStart === null) this.revealStart = this.time
    return slot
  }

  // Onda de choque (Continuar com Google): sai do cartão uma onda mais forte, o pano dá um
  // clarão e a luz corre até o ponto clicado (pixels CSS).
  shockwave(point: Point) {
    if (!this.isActive || this.isReducedMotion || !point) return
    this.shockwaveRing = this.startWave(true)
    this.shockwaveStart = this.time
    this.shockwaveTarget = { x: (point.x - this.origin.x) / this.viewWidth, y: (point.y - this.origin.y) / this.viewHeight }
    this.requestPaint()
  }

  get state() {
    if (!this.isActive || this.lost) return 'off'
    if (this.isReducedMotion) return 'estatico'
    return document.hidden || this.isPaused ? 'paused' : 'rodando'
  }

  setMode(mode: FabricMode, { immediate = false } = {}) {
    if (!this.isActive) return
    this.target = getIntensity(mode)
    this.spotlight = hasSpotlight(mode)
    this.canvas.dataset.mode = mode
    if (immediate || this.isReducedMotion) this.intensity = this.target
    if (this.isReducedMotion) this.draw()
  }

  setReduced(isReducedMotion: boolean) {
    if (!this.isActive || isReducedMotion === this.isReducedMotion) return
    this.isReducedMotion = isReducedMotion
    if (isReducedMotion) { this.stop(); this.intensity = this.target; this.draw() }
    else this.requestPaint()
    this.canvas.dataset.state = this.state
  }

  setPaused(isPaused: boolean) {
    if (!this.isActive || isPaused === this.isPaused) return
    this.isPaused = isPaused
    if (isPaused) this.stop()
    else this.requestPaint()
    this.canvas.dataset.state = this.state
  }

  private resize() {
    if (!this.isActive || this.lost) return
    const width = this.canvas.clientWidth || innerWidth
    const height = this.canvas.clientHeight || innerHeight
    if (!width || !height) return
    const quality = QUALITY_LEVELS[this.level]!
    const size = getBufferSize(width, height, devicePixelRatio, quality.scale, quality.maxPixels)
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
    this.requestPaint()
  }

  private get viewWidth() { return this.cssWidth || innerWidth }
  private get viewHeight() { return this.cssHeight || innerHeight }

  private requestPaint() {
    if (!this.isActive || !this.isBuilt || this.isReducedMotion || this.isPaused || this.frame || this.lost || this.discarded || document.hidden) return
    this.last = 0
    this.canvas.dataset.state = this.state
    this.frame = requestAnimationFrame(this.step)
  }

  private stop() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.canvas.dataset.state = this.state
  }

  private step = (now: number) => {
    this.frame = 0
    const elapsed = this.last ? now - this.last : 0
    this.last = now
    this.measure(now, elapsed)
    const dt = Math.min(elapsed / 1000, 1 / 20)
    this.time += dt
    const isShocked = this.time - this.shockwaveStart < SHOCKWAVE_SECONDS
    const crosshair = isShocked ? this.shockwaveTarget : (this.spotlight && this.mouse) || getOrbitingLight(this.time)
    const lightTau = isShocked ? SHOCKWAVE_LIGHT_TAU : LIGHT_TAU
    this.light = { x: approach(this.light.x, crosshair.x, dt, lightTau), y: approach(this.light.y, crosshair.y, dt, lightTau) }
    this.intensity = approach(this.intensity, this.target, dt, INTENSITY_TAU)
    this.glow = getCursorGlow(this.glow, !!this.pointer, dt)
    // Sem mouse o cursor fica onde estava e a velocidade decai até zero (o rastro da lente assenta).
    const nextCursor = this.pointer ? toFabricSpace(this.pointer.x - this.origin.x, this.pointer.y - this.origin.y, this.viewWidth, this.viewHeight) : this.cursor
    this.cursorVelocity = getCursorVelocity(this.cursorVelocity, this.cursor, nextCursor, dt)
    this.cursor = nextCursor
    this.syncCard(dt)
    const interval = QUALITY_LEVELS[this.level]!.interval
    if (!interval || now - this.lastDrawAt >= interval - 2) { this.lastDrawAt = now; this.draw() }
    this.frame = requestAnimationFrame(this.step)
  }

  // Ritmo de quadros em janelas de dois segundos; pausas longas (aba oculta, travadas) ficam de fora.
  private measure(now: number, elapsed: number) {
    const stats = this.frameStats
    if (!elapsed || elapsed > 250) { stats.start = now; stats.keyframes = 0; stats.total = 0; return }
    stats.keyframes++
    stats.total += elapsed
    if (now - stats.start < WINDOW_MS) return
    const level = getNextQualityLevel(this.level, stats.total / stats.keyframes)
    stats.start = now; stats.keyframes = 0; stats.total = 0
    if (level !== this.level) { this.level = level; this.resize() }
  }

  private draw() {
    const gl = this.gl
    if (!gl || !this.isBuilt || this.lost || this.discarded) return
    const u = this.uniforms
    gl.useProgram(this.program)
    gl.bindVertexArray(this.vao)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.uniform2f(u.uResolution, this.canvas.width, this.canvas.height)
    gl.uniform1f(u.uCssHeight, this.cssHeight || innerHeight)
    gl.uniform1f(u.uTime, this.time)
    gl.uniform1i(u.uLoopUnit, 1)
    gl.uniform2f(u.uLight, this.light.x, this.light.y)
    gl.uniform3f(u.uCursor, this.cursor.x, this.cursor.y, this.isReducedMotion ? 0 : this.glow)
    gl.uniform2f(u.uCursorVelocity, this.isReducedMotion ? 0 : this.cursorVelocity.x, this.isReducedMotion ? 0 : this.cursorVelocity.y)
    const shockwave = getShockwaveLevel(this.time - this.shockwaveStart)
    gl.uniform1f(u.uIntensity, this.intensity + 0.45 * shockwave)
    gl.uniform1f(u.uShockwave, shockwave)
    gl.uniform1f(u.uSpotlight, this.spotlight ? 1 : 0)
    gl.uniform4f(u.uCard, this.card.x, this.card.y, this.card.halfWidth, this.card.halfHeight)
    gl.uniform2f(u.uCardState, this.presence, this.isHovering)
    gl.uniform4fv(u.uRipples, getWaveAges(this.ripples, this.time))
    gl.uniform1f(u.uShockwaveRing, this.shockwaveRing)
    gl.uniform1f(u.uReveal, getRevealAge(this.spotlight && !this.isReducedMotion, this.revealStart, this.time))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
    // Primeiro quadro pronto: o CSS faz o canvas surgir sem piscar vazio.
    if (!this.canvas.dataset.ready) this.canvas.dataset.ready = 'true'
  }

  discard() {
    this.discarded = true
    this.stop()
    for (const [target, type, handler, options] of this.listeners) target.removeEventListener(type, handler, options)
    this.listeners = []
    this.observer?.disconnect()
    this.observer = null
    if (this.focus) this.clearCardVariables(this.focus)
    this.focus = null
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
