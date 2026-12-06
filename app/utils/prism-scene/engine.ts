// Cena 3D da landing com three.js: névoa escura ao fundo, um feixe de luz branca (com pontos de luz
// correndo, os dados de mercado) desce até um prisma de metal líquido desenhado em ASCII e sai num
// leque de luz, também em ASCII e colorido, com 40 fichas, uma por moeda, cada uma na cor da sua
// moeda. A rolagem move a câmera (setProgress), o prisma gira para o cursor e o cursor em movimento
// sopra os glifos e empurra as fichas (setPointer); tudo volta ao lugar, e o resto anda sozinho
// enquanto a aba está visível. Este é o único arquivo
// que importa o three: ele só é carregado por import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AddEquation, AdditiveBlending, BufferGeometry, CanvasTexture, CircleGeometry, Color, CustomBlending, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, HalfFloatType, Material, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, NearestFilter, NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_ANGLE, BEAM_ENTRY, BEAM_LENGTH, BEAM_START, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_COUNT,
  LIQUID_AMPLITUDE, MAX_POINTER_SPEED, NEUTRAL_COIN_COLOR, POINTER_FOLLOW_RATE, POINTER_TILT, PRISM_CELL_PX,
  SCATTER_RADIUS_PX, SCATTER_RETURN_SECONDS, SCATTER_STRENGTH, SPECTRUM_GAIN, createPushState, stepPush,
  getAtlasLayout, getBeamParticles, getCameraPose, getCoinColor, getFittedFov, getInitialTier, getNextTier, getRayLayout, getScatterGrid,
  type PushState, type QualityTier,
} from './model'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, BEAM_FRAGMENT, FAN_FRAGMENT, FOG_BACKDROP_FRAGMENT, LIGHT_VERTEX,
  SCATTER_SIMULATION_FRAGMENT, SPECTRUM_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, VEIL_FRAGMENT,
} from './shaders'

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
/** O prisma em ASCII entra depois do fundo e antes da luz. */
const PRISM_RENDER_ORDER = 0
// O véu do lado do texto vem depois de tudo.
const VEIL_RENDER_ORDER = 10
/** Fração da resolução da tela em que o cromo é renderizado antes de virar ASCII (uma amostra por célula basta). */
const PRISM_TARGET_SCALE: Record<QualityTier, number> = { high: 0.5, medium: 0.5, low: 0.35 }
/** Pontos de luz do feixe por nível de qualidade (fração do particleCount do nível). */
const PARTICLE_SHARE = 0.38
/** Maior passo da simulação do sopro, em segundos: a mola fica estável mesmo com quadros lentos. */
const MAX_SCATTER_STEP = 1 / 30
/** Quanto o cursor parado leva para parar de soprar (amortecimento exponencial, por segundo). */
const POINTER_VELOCITY_DECAY = 14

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

/** Cursor fora da janela: o prisma volta de frente. */
const POINTER_REST = new Vector2()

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

/** Caixa do prisma na tela, em px CSS da janela. */
export interface PrismScreenRect { left: number; top: number; width: number; height: number }

export interface PrismSceneOptions { onFallback: () => void; onReady: (prismRect: PrismScreenRect) => void; isReduced: boolean }

export class PrismScene {
  readonly canvas = document.createElement('canvas')
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.05, 120)
  private tier: QualityTier
  private prism!: Mesh
  /** Cópia invisível do prisma na cena principal: só escreve profundidade, para o feixe e as fichas passarem por trás. */
  private prismDepth!: Mesh
  private metal!: MeshPhysicalMaterial
  /** O cromo é renderizado sozinho nesta cena e textura; o quad ASCII lê dela. */
  private prismScene = new Scene()
  private prismTarget = new WebGLRenderTarget(1, 1)
  /** Glifos do prisma: uma partícula por célula da grade, desenhada deslocada pelo sopro. */
  private asciiParticles!: ShaderMaterial
  private asciiPoints!: Points
  /** A luz do leque é renderizada sozinha nesta cena e textura (com a profundidade do prisma); os glifos coloridos leem dela. */
  private spectrumScene = new Scene()
  private spectrumTarget = new WebGLRenderTarget(1, 1)
  private spectrumDepth!: Mesh
  private spectrumParticles!: ShaderMaterial
  private spectrumPoints!: Points
  /** As duas camadas de glifos (prisma e leque): mesma grade, mesmo sopro. */
  private glyphMaterials: ShaderMaterial[] = []
  /** Simulação do sopro: dois alvos (um texel por célula) que se alternam a cada quadro. */
  private scatterTargets: [WebGLRenderTarget, WebGLRenderTarget] | undefined
  private scatterGrid = { columns: 0, rows: 0, count: 0 }
  private scatterScene = new Scene()
  private scatterCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private scatterSimulation!: ShaderMaterial
  private hasScatter = false
  private backdrop!: ShaderMaterial
  private veil!: ShaderMaterial
  // Mesmo corte do CSS da landing: no celular o véu vai de baixo para cima.
  private narrowQuery = matchMedia('(max-width: 720px)')
  /** Cursor: alvo (-1..1, y para cima), posição suavizada, posição em px CSS e hora do último movimento. */
  private pointerTarget = new Vector2()
  private pointerCurrent = new Vector2()
  private pointerClient = new Vector2()
  /** Velocidade do cursor em px CSS por segundo, suavizada (y para baixo, como a tela). */
  private pointerVelocity = new Vector2()
  private hasPointer = false
  private lastPointerMoveTime = -Infinity
  private lastRenderTime = 0
  /** Relógio da superfície líquida, o mesmo objeto em qualquer material de metal criado. */
  private liquidTime = { value: 0 }
  private drawingSize = new Vector2()
  /** Materiais com uTime (fundo ASCII, feixe, leque, pontos). */
  private animated: ShaderMaterial[] = []
  private particles!: ShaderMaterial
  private coins: { token: Group; materials: (MeshPhysicalMaterial | MeshBasicMaterial)[] }[] = []
  private coinPhases: number[] = []
  /** Empurrão do cursor em cada ficha, em px CSS na tela (mesma física do sopro dos glifos). */
  private coinPushes: PushState[] = []
  private coinHome = new Vector3()
  private coinScreen = new Vector3()
  private cameraRight = new Vector3()
  private cameraUp = new Vector3()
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
  private onReady: (prismRect: PrismScreenRect) => void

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
    this.prismScene.environment = this.scene.environment
    this.prismScene.environmentIntensity = 1
    this.buildBackdrop()
    this.buildPrism()
    this.buildBeam()
    this.buildRays()
    this.buildCoins()
    this.buildVeil()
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

  /** Névoa escura em tela cheia, opaca e no fundo, atrás de tudo. */
  private buildBackdrop() {
    this.backdrop = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: FOG_BACKDROP_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uResolution: { value: new Vector2(1, 1) }, uLight: { value: new Vector2(0.6, 0.55) } },
      depthWrite: false,
      depthTest: false,
    }))
    const backdrop = new Mesh(this.track(new PlaneGeometry(2, 2)), this.backdrop)
    backdrop.frustumCulled = false
    backdrop.renderOrder = -1
    this.animated.push(this.backdrop)
    this.scene.add(backdrop)
  }

  /** Véu do lado do texto sobre toda a cena (ver VEIL_FRAGMENT). */
  private buildVeil() {
    this.veil = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: VEIL_FRAGMENT,
      uniforms: { uIsNarrow: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }))
    const veil = new Mesh(this.track(new PlaneGeometry(2, 2)), this.veil)
    veil.frustumCulled = false
    veil.renderOrder = VEIL_RENDER_ORDER
    this.scene.add(veil)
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
    this.prismScene.add(this.prism)
    this.prismDepth = new Mesh(geometry, this.track(new MeshBasicMaterial({ colorWrite: false })))
    this.prismDepth.renderOrder = PRISM_RENDER_ORDER
    this.scene.add(this.prismDepth)
    // A mesma máscara de profundidade na cena do leque: a luz continua escondida atrás do metal.
    this.spectrumDepth = new Mesh(geometry, this.track(new MeshBasicMaterial({ colorWrite: false })))
    this.spectrumDepth.renderOrder = -1
    this.spectrumScene.add(this.spectrumDepth)
    this.buildScatter()
  }

  /**
   * Glifos do prisma como partículas: o material que desenha um glifo por célula (lendo o cromo e o
   * sopro) e o quad da simulação do sopro. A grade e os alvos nascem no primeiro quadro (setScatterGrid).
   */
  private buildScatter() {
    const extensions = this.renderer.extensions
    this.hasScatter = extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float')
    this.asciiParticles = this.track(new ShaderMaterial({
      vertexShader: ASCII_PARTICLE_VERTEX,
      fragmentShader: ASCII_PARTICLE_FRAGMENT,
      uniforms: {
        uPrism: { value: this.prismTarget.texture },
        uState: { value: null },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }))
    this.asciiPoints = new Points(new BufferGeometry(), this.asciiParticles)
    this.asciiPoints.frustumCulled = false
    this.asciiPoints.renderOrder = PRISM_RENDER_ORDER
    this.scene.add(this.asciiPoints)
    this.spectrumParticles = this.track(new ShaderMaterial({
      vertexShader: SPECTRUM_PARTICLE_VERTEX,
      fragmentShader: SPECTRUM_PARTICLE_FRAGMENT,
      uniforms: {
        uSpectrum: { value: this.spectrumTarget.texture },
        uState: { value: null },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
        uGain: { value: SPECTRUM_GAIN },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }))
    // Mesma grade do prisma: a geometria é compartilhada e trocada junto em setScatterGrid.
    this.spectrumPoints = new Points(this.asciiPoints.geometry, this.spectrumParticles)
    this.spectrumPoints.frustumCulled = false
    this.spectrumPoints.renderOrder = LIGHT_RENDER_ORDER
    this.scene.add(this.spectrumPoints)
    this.glyphMaterials = [this.asciiParticles, this.spectrumParticles]
    this.scatterSimulation = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: SCATTER_SIMULATION_FRAGMENT,
      uniforms: {
        uState: { value: null },
        uGrid: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uPointer: { value: new Vector2() },
        uPointerVelocity: { value: new Vector2() },
        uRadius: { value: SCATTER_RADIUS_PX },
        uStrength: { value: SCATTER_STRENGTH },
        uReturnRate: { value: Math.PI * 2 / SCATTER_RETURN_SECONDS },
        uDelta: { value: 0 },
        uTime: { value: 0 },
      },
      blending: NoBlending,
      depthWrite: false,
      depthTest: false,
    }))
    const quad = new Mesh(this.track(new PlaneGeometry(2, 2)), this.scatterSimulation)
    quad.frustumCulled = false
    this.scatterScene.add(quad)
  }

  /** Refaz a grade de glifos (e zera o sopro) quando a tela ou o tamanho da célula muda. */
  private setScatterGrid(cell: number) {
    const grid = getScatterGrid(this.drawingSize.x, this.drawingSize.y, cell)
    if (grid.columns === this.scatterGrid.columns && grid.rows === this.scatterGrid.rows) return
    this.scatterGrid = grid
    const positions = new Float32Array(grid.count * 3)
    for (let index = 0; index < grid.count; index++) {
      positions[index * 3] = index % grid.columns
      positions[index * 3 + 1] = Math.floor(index / grid.columns)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    this.asciiPoints.geometry.dispose()
    this.asciiPoints.geometry = geometry
    this.spectrumPoints.geometry = geometry
    for (const material of this.glyphMaterials) material.uniforms.uGrid!.value.set(grid.columns, grid.rows)
    this.scatterSimulation.uniforms.uGrid!.value.set(grid.columns, grid.rows)
    this.disposeScatterTargets()
    if (!this.hasScatter) return
    const createTarget = () => new WebGLRenderTarget(grid.columns, grid.rows, {
      type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false,
    })
    this.scatterTargets = [createTarget(), createTarget()]
    // Alvos novos começam com lixo: os dois são zerados (todo glifo em casa, parado).
    this.renderer.setClearColor(0x000000, 0)
    for (const target of this.scatterTargets) {
      this.renderer.setRenderTarget(target)
      this.renderer.clear()
    }
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0x07080a, 1)
    this.setGlyphState(this.scatterTargets[0].texture)
  }

  private setGlyphState(texture: Texture | null) {
    for (const material of this.glyphMaterials) material.uniforms.uState!.value = texture
  }

  private disposeScatterTargets() {
    for (const target of this.scatterTargets ?? []) target.dispose()
    this.scatterTargets = undefined
    this.setGlyphState(null)
  }

  /** Um passo do sopro: lê o alvo atual, escreve no outro e troca. */
  private stepScatter(deltaSeconds: number, time: number, cell: number, pixelRatio: number) {
    if (!this.scatterTargets) return
    const [read, write] = this.scatterTargets
    const simulation = this.scatterSimulation.uniforms
    simulation.uState!.value = read.texture
    simulation.uCell!.value = cell
    simulation.uPointer!.value.set(this.pointerClient.x * pixelRatio, this.drawingSize.y - this.pointerClient.y * pixelRatio)
    simulation.uPointerVelocity!.value.set(this.pointerVelocity.x * pixelRatio, -this.pointerVelocity.y * pixelRatio)
    simulation.uRadius!.value = SCATTER_RADIUS_PX * pixelRatio
    simulation.uDelta!.value = Math.min(MAX_SCATTER_STEP, deltaSeconds)
    simulation.uTime!.value = time
    this.renderer.setRenderTarget(write)
    this.renderer.render(this.scatterScene, this.scatterCamera)
    this.renderer.setRenderTarget(null)
    this.scatterTargets = [write, read]
    this.setGlyphState(write.texture)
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
   * Fica na cena do leque: na tela ele aparece como glifos coloridos.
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
    this.spectrumScene.add(fan)
  }

  /**
   * Uma ficha por moeda viajando no seu raio: disco fino na cor da moeda com o ícone na face (os ícones vêm de /coins num atlas só), sempre virada para a câmera.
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
      // Corpo na cor da moeda (lida do próprio ícone ao carregar), com só um brilho de película por cima.
      const film = this.track(new MeshPhysicalMaterial({
        color: new Color().setRGB(...NEUTRAL_COIN_COLOR, SRGBColorSpace), metalness: 0.55, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06,
        iridescence: 0.25, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 620,
        transparent: true, opacity: 0,
      }))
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
        try {
          const color = getCoinColor(context.getImageData(x, y, size, size).data)
          film.color.setRGB(...color, SRGBColorSpace)
          // Um pouco de luz própria: a cor lê sobre a névoa mesmo de costas para o estúdio.
          film.emissive.setRGB(...color, SRGBColorSpace).multiplyScalar(0.18)
        }
        catch {
          // Canvas sem leitura (raro): a ficha fica neutra.
        }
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
      this.coinPushes.push(createPushState())
      group.add(token)
    })
    this.scene.add(group)
  }

  /**
   * Fichas no raio, empurradas pelo cursor em movimento: o lugar da ficha é projetado na tela, o
   * empurrão anda em px CSS (stepPush) e volta ao mundo no plano da câmera, na profundidade da ficha.
   * Com "reduzir movimento" (deltaSeconds 0 e cursor ignorado) as fichas ficam no lugar.
   */
  private placeCoins(time: number, deltaSeconds: number, isAnimated: boolean) {
    const width = this.canvas.clientWidth || 1
    const height = this.canvas.clientHeight || 1
    const isPushing = isAnimated && this.hasPointer
    this.camera.updateMatrixWorld()
    this.cameraRight.setFromMatrixColumn(this.camera.matrixWorld, 0)
    this.cameraUp.setFromMatrixColumn(this.camera.matrixWorld, 1)
    const viewHeightPerDistance = 2 * Math.tan(this.camera.fov * Math.PI / 360)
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
      const push = this.coinPushes[index]!
      this.coinHome.copy(token.position)
      this.coinScreen.copy(this.coinHome).project(this.camera)
      // Atrás da câmera não há o que empurrar: a ficha só volta para o lugar.
      const isInFront = this.coinScreen.z < 1
      stepPush(push, {
        homeX: (this.coinScreen.x * 0.5 + 0.5) * width,
        homeY: (0.5 - this.coinScreen.y * 0.5) * height,
        pointerX: this.pointerClient.x,
        pointerY: this.pointerClient.y,
        pointerVelocityX: isPushing && isInFront ? this.pointerVelocity.x : 0,
        pointerVelocityY: isPushing && isInFront ? this.pointerVelocity.y : 0,
        seed: coinPhase,
      }, deltaSeconds)
      // px CSS → unidades da cena na profundidade da ficha (y da tela para baixo, da cena para cima).
      const depth = this.coinHome.sub(this.camera.position).dot(this.camera.getWorldDirection(this.coinScreen))
      const unitsPerPixel = viewHeightPerDistance * Math.max(depth, 0.1) / height
      token.position.addScaledVector(this.cameraRight, push.x * unitsPerPixel).addScaledVector(this.cameraUp, -push.y * unitsPerPixel)
      // De frente para a câmera, balançando um pouco: o filme fino muda de cor com o ângulo.
      token.lookAt(this.camera.position)
      token.rotateY(Math.sin(time * 0.6 + coinPhase * 12) * 0.45)
      token.rotateX(Math.cos(time * 0.5 + coinPhase * 7) * 0.2)
      // Empurrada, a ficha tomba um pouco para o lado em que foi.
      token.rotateZ(-push.velocityX * 0.0004)
      token.rotateX(push.velocityY * 0.0004)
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
    this.resizePrismTarget()
    this.camera.aspect = width / height
    this.needsRender = true
    this.requestFrame()
  }

  private resizePrismTarget() {
    this.renderer.getDrawingBufferSize(this.drawingSize)
    const scale = PRISM_TARGET_SCALE[this.tier]
    const width = Math.max(1, Math.round(this.drawingSize.x * scale))
    const height = Math.max(1, Math.round(this.drawingSize.y * scale))
    this.prismTarget.setSize(width, height)
    this.spectrumTarget.setSize(width, height)
  }

  /** Cursor em coordenadas da janela (px CSS). O prisma gira para ele e os glifos em volta se agitam. */
  setPointer(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = clientX - rect.left
    const y = clientY - rect.top
    const now = performance.now()
    const elapsedSeconds = (now - this.lastPointerMoveTime) / 1000
    if (this.hasPointer && elapsedSeconds > 0.001 && elapsedSeconds < 0.2) {
      const velocityX = (x - this.pointerClient.x) / elapsedSeconds
      const velocityY = (y - this.pointerClient.y) / elapsedSeconds
      this.pointerVelocity.lerp(new Vector2(velocityX, velocityY), 0.5)
      if (this.pointerVelocity.length() > MAX_POINTER_SPEED) this.pointerVelocity.setLength(MAX_POINTER_SPEED)
    }
    this.pointerClient.set(x, y)
    this.pointerTarget.set(this.pointerClient.x / rect.width * 2 - 1, 1 - this.pointerClient.y / rect.height * 2)
    this.hasPointer = true
    this.lastPointerMoveTime = now
  }

  /** O cursor saiu da janela: o prisma volta devagar ao repouso. */
  clearPointer() {
    this.hasPointer = false
    this.pointerVelocity.set(0, 0)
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
    const deltaSeconds = this.lastRenderTime ? Math.min(0.1, (now - this.lastRenderTime) / 1000) : 0
    this.lastRenderTime = now
    const pose = getCameraPose(this.progress, this.camera.aspect)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    // Com "reduzir movimento" o prisma não segue o cursor: fica na pose da parada.
    const pointerGoal = isAnimated && this.hasPointer ? this.pointerTarget : POINTER_REST
    this.pointerCurrent.lerp(pointerGoal, 1 - Math.exp(-deltaSeconds * POINTER_FOLLOW_RATE))
    this.prism.rotation.y = Math.sin(time * 0.35) * 0.06 + this.pointerCurrent.x * POINTER_TILT.y
    this.prism.rotation.x = Math.sin(time * 0.23) * 0.03 - this.pointerCurrent.y * POINTER_TILT.x
    this.prismDepth.rotation.copy(this.prism.rotation)
    this.spectrumDepth.rotation.copy(this.prism.rotation)
    for (const material of this.animated) material.uniforms.uTime!.value = time
    this.liquidTime.value = time
    this.renderer.getDrawingBufferSize(this.drawingSize)
    this.backdrop.uniforms.uResolution!.value.copy(this.drawingSize)
    this.veil.uniforms.uIsNarrow!.value = this.narrowQuery.matches ? 1 : 0
    const pixelRatio = this.renderer.getPixelRatio()
    const cell = PRISM_CELL_PX[this.tier] * pixelRatio
    this.setScatterGrid(cell)
    for (const material of this.glyphMaterials) {
      material.uniforms.uResolution!.value.copy(this.drawingSize)
      material.uniforms.uCell!.value = cell
    }
    // Cursor parado para de soprar logo; com "reduzir movimento" os glifos ficam em casa.
    if (now - this.lastPointerMoveTime > 40) this.pointerVelocity.multiplyScalar(Math.exp(-deltaSeconds * POINTER_VELOCITY_DECAY))
    const isScattering = isAnimated && !!this.scatterTargets
    for (const material of this.glyphMaterials) material.uniforms.uScatterAmount!.value = isScattering ? 1 : 0
    // O fundo clareia onde a luz entra no prisma, acompanhando a câmera.
    this.lightPoint.set(...BEAM_ENTRY).project(this.camera)
    this.backdrop.uniforms.uLight!.value.set(this.lightPoint.x * 0.5 + 0.5, this.lightPoint.y * 0.5 + 0.5)
    this.placeCoins(time, isAnimated ? deltaSeconds : 0, isAnimated)
    // Primeiro o cromo sozinho, em fundo transparente, na textura que o quad ASCII lê.
    this.renderer.setRenderTarget(this.prismTarget)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.clear()
    this.renderer.render(this.prismScene, this.camera)
    // Depois a luz do leque, também sozinha, na textura dos glifos coloridos.
    this.renderer.setRenderTarget(this.spectrumTarget)
    this.renderer.clear()
    this.renderer.render(this.spectrumScene, this.camera)
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0x07080a, 1)
    if (isScattering) this.stepScatter(deltaSeconds, time, cell, pixelRatio)
    this.renderer.render(this.scene, this.camera)
    if (this.canvas.dataset.ready === undefined) {
      this.canvas.dataset.ready = ''
      this.onReady(this.getPrismScreenRect())
    }
    this.needsRender = false
    if (isAnimated) this.measure(now)
    if (isAnimated) this.requestFrame()
  }

  /**
   * Caixa do prisma na tela com a câmera do último quadro: os 6 cantos do vidro projetados. A abertura
   * usa para levar o prisma em ASCII do centro até onde o prisma 3D acende.
   */
  getPrismScreenRect(): PrismScreenRect {
    const canvasRect = this.canvas.getBoundingClientRect()
    const corners: [number, number][] = [[0, PRISM_HEIGHT * 2 / 3], [PRISM_SIDE / 2, -PRISM_HEIGHT / 3], [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3]]
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    const point = new Vector3()
    this.prism.updateMatrixWorld()
    for (const [x, y] of corners) {
      for (const z of [-PRISM_DEPTH / 2, PRISM_DEPTH / 2]) {
        point.set(x, y, z)
        this.prism.localToWorld(point).project(this.camera)
        const screenX = (point.x * 0.5 + 0.5) * canvasRect.width
        const screenY = (0.5 - point.y * 0.5) * canvasRect.height
        minX = Math.min(minX, screenX)
        maxX = Math.max(maxX, screenX)
        minY = Math.min(minY, screenY)
        maxY = Math.max(maxY, screenY)
      }
    }
    return { left: canvasRect.left + minX, top: canvasRect.top + minY, width: maxX - minX, height: maxY - minY }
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
    this.resizePrismTarget()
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
    const dispose = (object: unknown) => {
      if (object instanceof Mesh || object instanceof Points) {
        object.geometry?.dispose()
        const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material]
        for (const material of materials) {
          const map = (material as Material & { map?: Texture | null }).map
          map?.dispose()
          material.dispose()
        }
      }
    }
    this.scene.traverse(dispose)
    this.prismScene.traverse(dispose)
    this.prismTarget.dispose()
    this.spectrumScene.traverse(dispose)
    this.spectrumTarget.dispose()
    this.disposeScatterTargets()
    this.scatterScene.traverse(dispose)
    for (const resource of this.disposables) resource.dispose()
    this.disposables = []
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
