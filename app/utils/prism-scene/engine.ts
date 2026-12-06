// Cena 3D da landing com three.js: candles em ASCII rolando ao fundo, um feixe de luz branca (com
// pontos de luz correndo, os dados de mercado) desce até um prisma de metal líquido e sai em 40 raios
// coloridos, um por moeda. A rolagem move a câmera (setProgress); o resto anda sozinho
// enquanto a aba está visível. Este é o único arquivo que importa o three: ele só é carregado por
// import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, Material, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_ANGLE, BEAM_ENTRY, BEAM_LENGTH, BEAM_START, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_COUNT,
  LIQUID_AMPLITUDE, getAtlasLayout, getBeamParticles, getCameraPose, getFittedFov, getInitialTier, getNextTier, getRayLayout,
  type QualityTier,
} from './model'
import { ASCII_CANDLES_FRAGMENT, BACKDROP_VERTEX, BEAM_FRAGMENT, FAN_FRAGMENT, LIGHT_VERTEX } from './shaders'

const ATLAS_CELL_PX = 128
/** Moedas viajando pelos raios: entre estas distâncias do prisma, em unidades da cena. */
const COIN_NEAR = 2.2
const COIN_FAR = 22
/** Raio da ficha de cada moeda, em unidades da cena. */
const COIN_RADIUS = 0.15
const COIN_THICKNESS = 0.035
const FRAME_SAMPLE = 90
const FAN_SEGMENTS = 96
/** Ordem de desenho: a luz (feixe, leque, pontos) antes das moedas, para nunca riscar um ícone. */
const LIGHT_RENDER_ORDER = 1
const COIN_RENDER_ORDER = 2
/** Pontos de luz do feixe por nível de qualidade (fração do particleCount do nível). */
const PARTICLE_SHARE = 0.38

/**
 * Superfície líquida: o vértice sobe e desce ao longo da normal por ondas que se cruzam, e a normal
 * acompanha a inclinação dessas ondas (diferença finita), para os reflexos escorrerem pelo cromo.
 */
const LIQUID_FUNCTION = /* glsl */ `
uniform float uLiquidTime;
float liquid(vec3 p) {
  float t = uLiquidTime;
  return 0.5 * sin(p.x * 2.1 + t * 0.9) * sin(p.y * 2.7 - t * 0.7)
       + 0.3 * sin(p.z * 3.1 + p.x * 1.3 + t * 1.1)
       + 0.2 * sin((p.x + p.y) * 3.4 - p.z * 1.7 - t * 1.3);
}
`
const LIQUID_NORMAL = /* glsl */ `
#include <beginnormal_vertex>
const float LIQUID_STEP = 0.02;
vec3 liquidGradient = vec3(
  liquid(position + vec3(LIQUID_STEP, 0.0, 0.0)) - liquid(position - vec3(LIQUID_STEP, 0.0, 0.0)),
  liquid(position + vec3(0.0, LIQUID_STEP, 0.0)) - liquid(position - vec3(0.0, LIQUID_STEP, 0.0)),
  liquid(position + vec3(0.0, 0.0, LIQUID_STEP)) - liquid(position - vec3(0.0, 0.0, LIQUID_STEP))
) / (2.0 * LIQUID_STEP);
// A normal inclina um pouco mais do que o vértice anda: os reflexos escorrem sem virar manchas.
objectNormal = normalize(objectNormal - (liquidGradient - dot(liquidGradient, objectNormal) * objectNormal) * ${(LIQUID_AMPLITUDE * 1.6).toFixed(3)});
`
const LIQUID_POSITION = /* glsl */ `
#include <begin_vertex>
transformed += normalize(normal) * liquid(position) * ${LIQUID_AMPLITUDE.toFixed(3)};
`

const PARTICLE_COLORS = { white: new Color('#f4f6f2'), green: new Color('#c8ef94'), red: new Color('#ffb3bc') }

/** Pontos do feixe: andam na GPU (sem laço por quadro na CPU) e se apertam até virar luz perto do prisma. */
const PARTICLE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uStart;
uniform vec3 uDirection;
uniform float uLength;
attribute float aOffset;
attribute float aSpread;
attribute float aAngle;
attribute float aSize;
attribute vec3 color;
varying vec3 vColor;
varying float vFade;
void main() {
  float offset = fract(aOffset + uTime * 0.045);
  vec3 side = normalize(vec3(-uDirection.y, uDirection.x, 0.0));
  vec3 depth = vec3(0.0, 0.0, 1.0);
  float spread = aSpread * pow(1.0 - offset, 1.3);
  vec3 position = uStart + uDirection * offset * uLength + (side * sin(aAngle) * 0.6 + depth * cos(aAngle)) * spread;
  vec4 view = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = aSize * uPixelRatio * 46.0 / -view.z;
  vColor = color;
  vFade = smoothstep(0.0, 0.12, offset) * smoothstep(1.0, 0.9, offset);
}
`
const PARTICLE_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main() {
  float distance = length(gl_PointCoord - 0.5) * 2.0;
  float light = exp(-distance * distance * 5.0) * vFade;
  if (light < 0.01) discard;
  gl_FragColor = vec4(vColor * light, 1.0);
}
`

export interface PrismSceneOptions { onFallback: () => void; onReady: () => void; isReduced: boolean }

export class PrismScene {
  readonly canvas = document.createElement('canvas')
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.05, 120)
  private tier: QualityTier
  private prism!: Mesh
  private metal!: MeshPhysicalMaterial
  private backdrop!: ShaderMaterial
  /** Relógio da superfície líquida, o mesmo objeto em qualquer material de metal criado. */
  private liquidTime = { value: 0 }
  private drawingSize = new Vector2()
  /** Materiais com uTime (fundo ASCII, feixe, leque, pontos). */
  private animated: ShaderMaterial[] = []
  private particles!: ShaderMaterial
  private coins: { token: Group; materials: (MeshPhysicalMaterial | MeshBasicMaterial)[] }[] = []
  private coinPhases: number[] = []
  private rays = getRayLayout(PORTFOLIO.length, RAY_SPREAD, RAY_BASE_ANGLE)
  private progress = 0
  private isReduced: boolean
  private isVisible = !document.hidden
  private isPaused = false
  private frame = 0
  private startTime = performance.now()
  private lastFrameTime = 0
  private frameTimes: number[] = []
  private needsRender = true
  private observer?: ResizeObserver
  private disposables: { dispose: () => void }[] = []
  private lightPoint = new Vector3()
  private onFallback: () => void
  private onReady: () => void

  constructor({ onFallback, onReady, isReduced }: PrismSceneOptions) {
    this.onFallback = onFallback
    this.onReady = onReady
    this.isReduced = isReduced
    const isMobile = matchMedia('(pointer: coarse)').matches
    this.tier = getInitialTier({ isMobile, cpuCount: navigator.hardwareConcurrency ?? 4 })
    this.canvas.className = 'prism-scene'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: this.tier === 'high', alpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x07080a, 1)
    this.applyPixelRatio()
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    document.addEventListener('visibilitychange', this.handleVisibility)
    this.build()
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault()
    this.onFallback()
  }

  private handleVisibility = () => {
    this.isVisible = !document.hidden
    if (this.isVisible) this.requestFrame()
  }

  private getPixelRatio() {
    return Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[this.tier].pixelRatioCap)
  }

  private applyPixelRatio() {
    this.renderer.setPixelRatio(this.getPixelRatio())
    if (this.particles) this.particles.uniforms.uPixelRatio!.value = this.getPixelRatio()
  }

  private track<T extends { dispose: () => void }>(resource: T): T {
    this.disposables.push(resource)
    return resource
  }

  private build() {
    this.scene.environment = this.createStudioEnvironment()
    this.scene.environmentIntensity = 1
    this.buildBackdrop()
    this.buildPrism()
    this.buildBeam()
    this.buildRays()
    this.buildCoins()
  }

  /**
   * Estúdio só para os reflexos do cromo: fundo preto e faixas de luz branca (softboxes) com uma
   * faixa no verde da marca. É o alto contraste preto e branco que faz o metal parecer metal.
   */
  private createStudioEnvironment(): Texture {
    const studio = new Scene()
    // Quase preto, não preto: sem buracos chapados que viram manchas no metal ondulado.
    studio.background = new Color(0x15171b)
    const strips: { size: [number, number]; position: [number, number, number]; color: string; intensity: number }[] = [
      { size: [12, 1.4], position: [0, 7, 1], color: '#ffffff', intensity: 3 },
      { size: [0.9, 9], position: [-7, 0.5, 2.5], color: '#ffffff', intensity: 2.4 },
      { size: [0.5, 9], position: [6.5, 0, -2], color: '#ffffff', intensity: 1.8 },
      { size: [9, 0.4], position: [0, -3.5, 7], color: '#ffffff', intensity: 1.4 },
      { size: [0.35, 7], position: [3.5, 0.5, 7], color: '#b6ec86', intensity: 1.6 },
      // Atrás da câmera da abertura: a face da frente reflete estas, senão fica um buraco preto.
      { size: [14, 1.1], position: [0, 3.2, 11], color: '#ffffff', intensity: 2.6 },
      { size: [14, 0.5], position: [0, -1.6, 11], color: '#ffffff', intensity: 1.6 },
      { size: [1.4, 10], position: [-5, 0, 10], color: '#ffffff', intensity: 2 },
      { size: [0.6, 10], position: [6, 0, 9], color: '#ffffff', intensity: 1.2 },
      { size: [1.2, 10], position: [9, 1, -5], color: '#ffffff', intensity: 1.6 },
    ]
    const resources: { dispose: () => void }[] = []
    for (const strip of strips) {
      const geometry = new PlaneGeometry(...strip.size)
      const material = new MeshBasicMaterial({ color: new Color(strip.color).multiplyScalar(strip.intensity), side: DoubleSide })
      resources.push(geometry, material)
      const mesh = new Mesh(geometry, material)
      mesh.position.set(...strip.position)
      mesh.lookAt(0, 0, 0)
      studio.add(mesh)
    }
    const pmrem = new PMREMGenerator(this.renderer)
    const texture = this.track(pmrem.fromScene(studio, 0.02).texture)
    pmrem.dispose()
    for (const resource of resources) resource.dispose()
    return texture
  }

  /** Candles em ASCII em tela cheia, opacos e no fundo, atrás de tudo. */
  private buildBackdrop() {
    this.backdrop = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: ASCII_CANDLES_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uResolution: { value: new Vector2(1, 1) }, uPixelRatio: { value: 1 }, uLight: { value: new Vector2(0.6, 0.55) } },
      depthWrite: false,
      depthTest: false,
    }))
    const backdrop = new Mesh(this.track(new PlaneGeometry(2, 2)), this.backdrop)
    backdrop.frustumCulled = false
    backdrop.renderOrder = -1
    this.animated.push(this.backdrop)
    this.scene.add(backdrop)
  }

  /** Cromo escovado, um tom abaixo do texto. Com superfície líquida, o vértice ondula na GPU (onBeforeCompile). */
  private createMetal(tier: QualityTier): MeshPhysicalMaterial {
    const material = new MeshPhysicalMaterial({
      color: new Color('#80868f'), metalness: 1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12,
      envMapIntensity: 0.55, side: FrontSide,
    })
    if (!QUALITY_TIERS[tier].hasLiquidSurface) return material
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLiquidTime = this.liquidTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${LIQUID_FUNCTION}`)
        .replace('#include <beginnormal_vertex>', LIQUID_NORMAL)
        .replace('#include <begin_vertex>', LIQUID_POSITION)
    }
    material.customProgramCacheKey = () => 'liquid-metal'
    return material
  }

  /**
   * Prisma triangular de bordas arredondadas, com a malha subdividida (a superfície líquida precisa
   * de vértices no meio das faces) e normais suaves (vértices fundidos), sem rachar nas arestas.
   */
  private buildPrism() {
    const shape = new Shape()
    shape.moveTo(0, PRISM_HEIGHT * 2 / 3)
    shape.lineTo(PRISM_SIDE / 2, -PRISM_HEIGHT / 3)
    shape.lineTo(-PRISM_SIDE / 2, -PRISM_HEIGHT / 3)
    shape.closePath()
    const bevel = 0.1
    const extruded = new ExtrudeGeometry(shape, { depth: PRISM_DEPTH - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 1 })
    extruded.translate(0, 0, -(PRISM_DEPTH - bevel * 2) / 2)
    const tessellated = new TessellateModifier(0.075, 9).modify(extruded)
    extruded.dispose()
    tessellated.deleteAttribute('normal')
    tessellated.deleteAttribute('uv')
    const geometry = this.track(mergeVertices(tessellated, 1e-4))
    tessellated.dispose()
    geometry.computeVertexNormals()
    this.metal = this.createMetal(this.tier)
    this.prism = new Mesh(geometry, this.metal)
    this.scene.add(this.prism)
  }

  /** Material de luz aditiva (feixe e leque): soma no fundo, sem escrever profundidade. */
  private createLightMaterial(fragmentShader: string, intensity: number) {
    const material = this.track(new ShaderMaterial({
      vertexShader: LIGHT_VERTEX,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: intensity } },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }))
    this.animated.push(material)
    return material
  }

  private addLight<T extends Mesh | Points>(object: T): T {
    object.renderOrder = LIGHT_RENDER_ORDER
    this.scene.add(object)
    return object
  }

  /** Feixe em dois planos cruzados ao longo do eixo, para não sumir quando visto de lado. */
  private createBeamSegment(from: Vector3, to: Vector3, width: number, intensity: number) {
    const length = from.distanceTo(to)
    const material = this.createLightMaterial(BEAM_FRAGMENT, intensity)
    const geometry = this.track(new PlaneGeometry(length, width))
    const group = new Group()
    for (const angle of [0, Math.PI / 2]) {
      const plane = new Mesh(geometry, material)
      plane.rotation.x = angle
      plane.renderOrder = LIGHT_RENDER_ORDER
      group.add(plane)
    }
    group.position.copy(from).add(to).multiplyScalar(0.5)
    group.rotation.z = Math.atan2(to.y - from.y, to.x - from.x)
    return group
  }

  private buildBeam() {
    const start = new Vector3(...BEAM_START)
    const entry = new Vector3(...BEAM_ENTRY)
    // O metal é opaco: o feixe para na face e o leque sai da outra.
    this.scene.add(this.createBeamSegment(start, entry, 0.7, 1))

    const count = Math.round(QUALITY_TIERS[this.tier].particleCount * PARTICLE_SHARE)
    const particles = getBeamParticles(count, 11)
    const geometry = this.track(new BufferGeometry())
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute('aOffset', new Float32BufferAttribute(particles.map(particle => particle.offset), 1))
    geometry.setAttribute('aSpread', new Float32BufferAttribute(particles.map(particle => particle.spread), 1))
    geometry.setAttribute('aAngle', new Float32BufferAttribute(particles.map(particle => particle.angle), 1))
    geometry.setAttribute('aSize', new Float32BufferAttribute(particles.map(particle => particle.size), 1))
    geometry.setAttribute('color', new Float32BufferAttribute(particles.flatMap(particle => PARTICLE_COLORS[particle.tone].toArray()), 3))
    this.particles = this.track(new ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.getPixelRatio() },
        uStart: { value: start },
        uDirection: { value: new Vector3(Math.cos(BEAM_ANGLE), Math.sin(BEAM_ANGLE), 0) },
        uLength: { value: BEAM_LENGTH },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }))
    this.animated.push(this.particles)
    const points = new Points(geometry, this.particles)
    points.frustumCulled = false
    this.addLight(points)
  }

  /**
   * Espectro: uma folha contínua de luz iridescente saindo do prisma (um triângulo por fatia, cor
   * calculada no shader pelo ângulo). Vai longe o bastante para sair do quadro em qualquer parada.
   */
  private buildRays() {
    const positions: number[] = []
    const fanSpread = RAY_SPREAD * 1.12
    const topAngle = RAY_BASE_ANGLE + fanSpread / 2
    const pointAt = (t: number) => {
      const angle = topAngle - t * fanSpread
      return [RAY_EXIT[0] + Math.cos(angle) * RAY_LENGTH, RAY_EXIT[1] + Math.sin(angle) * RAY_LENGTH, 0]
    }
    for (let index = 0; index < FAN_SEGMENTS; index++) {
      positions.push(...RAY_EXIT, ...pointAt(index / FAN_SEGMENTS), ...pointAt((index + 1) / FAN_SEGMENTS))
    }
    const geometry = this.track(new BufferGeometry())
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2))
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.length), 3))
    const material = this.createLightMaterial(FAN_FRAGMENT, 0.5)
    Object.assign(material.uniforms, {
      uExit: { value: new Vector2(RAY_EXIT[0], RAY_EXIT[1]) },
      uTopAngle: { value: topAngle },
      uSpread: { value: fanSpread },
      uLength: { value: RAY_LENGTH },
    })
    const fan = new Mesh(geometry, material)
    fan.frustumCulled = false
    this.addLight(fan)
  }

  /**
   * Uma ficha iridescente por moeda viajando no seu raio: disco fino de película holográfica com o
   * ícone na face (os ícones vêm de /coins num atlas só), sempre virada para a câmera.
   */
  private buildCoins() {
    const layout = getAtlasLayout(PORTFOLIO.length)
    const atlas = document.createElement('canvas')
    atlas.width = atlas.height = Math.max(layout.columns, layout.rows) * ATLAS_CELL_PX
    const context = atlas.getContext('2d')!
    const texture = this.track(new CanvasTexture(atlas))
    texture.colorSpace = SRGBColorSpace
    const group = new Group()
    const maps: Texture[] = []
    const discGeometry = this.track(new CylinderGeometry(COIN_RADIUS, COIN_RADIUS, COIN_THICKNESS, 40, 1))
    discGeometry.rotateX(Math.PI / 2)
    const faceGeometry = this.track(new CircleGeometry(COIN_RADIUS * 0.8, 40))
    PORTFOLIO.forEach((coin, index) => {
      const cell = layout.cells[index]!
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => {
        const size = cell.size * atlas.width
        const x = cell.u * atlas.width
        const y = cell.v * atlas.height
        context.save()
        context.beginPath()
        context.arc(x + size / 2, y + size / 2, size / 2 - 4, 0, Math.PI * 2)
        context.clip()
        context.drawImage(image, x + 4, y + 4, size - 8, size - 8)
        context.restore()
        // Os recortes são clones da mesma textura: cada um precisa saber que a imagem mudou.
        for (const map of maps) map.needsUpdate = true
        this.needsRender = true
      }
      image.src = `/coins/${coin.asset.toLowerCase()}.webp`
      // Cada face usa a mesma imagem com um recorte próprio (o clone não copia os pixels).
      const map = this.track(texture.clone())
      map.repeat.set(cell.size, cell.size)
      map.offset.set(cell.u, 1 - cell.v - cell.size)
      maps.push(map)
      // Película holográfica: corpo claro, a cor vem do filme fino refletindo o estúdio.
      const film = this.track(new MeshPhysicalMaterial({
        color: new Color('#c9ced8'), metalness: 0.35, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05,
        iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 620,
        transparent: true, opacity: 0,
      }))
      const face = this.track(new MeshBasicMaterial({ map, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }))
      const token = new Group()
      const disc = new Mesh(discGeometry, film)
      const icon = new Mesh(faceGeometry, face)
      icon.position.z = COIN_THICKNESS / 2 + 0.002
      disc.renderOrder = COIN_RENDER_ORDER
      icon.renderOrder = COIN_RENDER_ORDER + 1
      token.add(disc, icon)
      this.coins.push({ token, materials: [film, face] })
      this.coinPhases.push((index * 0.618) % 1)
      group.add(token)
    })
    this.scene.add(group)
  }

  private placeCoins(time: number) {
    // As moedas aparecem quando a câmera chega ao espectro e somem antes da autoria.
    const stop = this.progress * (STOP_COUNT - 1)
    const visibility = Math.max(0, Math.min(1, stop - 2.2, 4.8 - stop))
    const exit = new Vector3(...RAY_EXIT)
    this.coins.forEach(({ token, materials }, index) => {
      const ray = this.rays[index]!
      const coinPhase = this.coinPhases[index]!
      const phase = (coinPhase + time * 0.018) % 1
      const distance = COIN_NEAR + phase * (COIN_FAR - COIN_NEAR)
      token.position.copy(exit).addScaledVector(new Vector3(...ray.direction), distance)
      token.position.y += 0.12 + Math.sin(time * 0.8 + coinPhase * 9) * 0.03
      // De frente para a câmera, balançando um pouco: o filme fino muda de cor com o ângulo.
      token.lookAt(this.camera.position)
      token.rotateY(Math.sin(time * 0.6 + coinPhase * 12) * 0.45)
      token.rotateX(Math.cos(time * 0.5 + coinPhase * 7) * 0.2)
      // Nasce e morre em fade nas pontas do raio.
      const edge = Math.min(1, phase * 6, (1 - phase) * 4)
      const opacity = visibility * edge
      for (const material of materials) material.opacity = opacity
      token.visible = opacity > 0.01
    })
  }

  attach(host: HTMLElement) {
    host.append(this.canvas)
    this.observer = new ResizeObserver(() => this.resize(host))
    this.observer.observe(host)
    this.resize(host)
    this.requestFrame()
    return this
  }

  private resize(host: HTMLElement) {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.needsRender = true
    this.requestFrame()
  }

  setProgress(progress: number) {
    if (progress === this.progress) return
    this.progress = progress
    this.needsRender = true
    this.requestFrame()
  }

  setReduced(isReduced: boolean) {
    this.isReduced = isReduced
    this.needsRender = true
    this.requestFrame()
  }

  /** Pausa quando a cena some por trás da tela de login no fim da landing. */
  setPaused(isPaused: boolean) {
    this.isPaused = isPaused
    if (isPaused) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
    else {
      this.needsRender = true
      this.requestFrame()
    }
  }

  private requestFrame() {
    if (!this.frame && this.isVisible && !this.isPaused) this.frame = requestAnimationFrame(this.render)
  }

  private render = (now: number) => {
    this.frame = 0
    // Com "reduzir movimento" nada anda sozinho: a cena só redesenha quando a parada muda.
    const isAnimated = !this.isReduced
    if (!isAnimated && !this.needsRender) return
    const time = isAnimated ? (now - this.startTime) / 1000 : 0
    const pose = getCameraPose(this.progress, this.camera.aspect)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.prism.rotation.y = Math.sin(time * 0.35) * 0.06
    this.prism.rotation.x = Math.sin(time * 0.23) * 0.03
    for (const material of this.animated) material.uniforms.uTime!.value = time
    this.liquidTime.value = time
    this.renderer.getDrawingBufferSize(this.drawingSize)
    this.backdrop.uniforms.uResolution!.value.copy(this.drawingSize)
    this.backdrop.uniforms.uPixelRatio!.value = this.renderer.getPixelRatio()
    // O fundo clareia onde a luz entra no prisma, acompanhando a câmera.
    this.lightPoint.set(...BEAM_ENTRY).project(this.camera)
    this.backdrop.uniforms.uLight!.value.set(this.lightPoint.x * 0.5 + 0.5, this.lightPoint.y * 0.5 + 0.5)
    this.placeCoins(time)
    this.renderer.render(this.scene, this.camera)
    if (this.canvas.dataset.ready === undefined) {
      this.canvas.dataset.ready = ''
      this.onReady()
    }
    this.needsRender = false
    if (isAnimated) this.measure(now)
    if (isAnimated) this.requestFrame()
  }

  /** Mede a média dos quadros e desce de qualidade se a máquina não acompanhar. */
  private measure(now: number) {
    if (this.lastFrameTime) this.frameTimes.push(now - this.lastFrameTime)
    this.lastFrameTime = now
    if (this.frameTimes.length < FRAME_SAMPLE) return
    const average = this.frameTimes.reduce((sum, value) => sum + value, 0) / this.frameTimes.length
    this.frameTimes = []
    const next = getNextTier(this.tier, average)
    if (next === this.tier) return
    const hadLiquidSurface = QUALITY_TIERS[this.tier].hasLiquidSurface
    this.tier = next
    this.applyPixelRatio()
    if (hadLiquidSurface !== QUALITY_TIERS[next].hasLiquidSurface) {
      this.metal.dispose()
      this.metal = this.createMetal(next)
      this.prism.material = this.metal
    }
  }

  discard() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.observer?.disconnect()
    document.removeEventListener('visibilitychange', this.handleVisibility)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry?.dispose()
        const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material]
        for (const material of materials) {
          const map = (material as Material & { map?: Texture | null }).map
          map?.dispose()
          material.dispose()
        }
      }
    })
    for (const resource of this.disposables) resource.dispose()
    this.disposables = []
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
