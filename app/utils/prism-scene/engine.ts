// Cena 3D da landing com three.js: fundo preto sólido (#07080a), um feixe de luz branca (com pontos de luz
// correndo, os dados de mercado) desce até um prisma de metal líquido desenhado em ASCII e sai num
// leque de luz, também em ASCII e colorido, com 40 fichas, uma por moeda, cada uma na cor da sua
// moeda. A rolagem move a câmera (setProgress), o prisma gira para o cursor e o cursor em movimento
// sopra os glifos e empurra as fichas (setPointer); tudo volta ao lugar, e o resto anda sozinho
// enquanto a aba está visível. Este é o único arquivo
// que importa o three: ele só é carregado por import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, HalfFloatType, Material, Mesh, MeshBasicMaterial,
  MathUtils, Matrix4, MeshPhysicalMaterial, NearestFilter, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_ENTRY, BEAM_START, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_COUNT,
  LIQUID_AMPLITUDE, MAX_POINTER_SPEED, NEUTRAL_COIN_COLOR, POINTER_FOLLOW_RATE, POINTER_TILT, PRISM_CELL_PX,
  SCATTER_RADIUS_PX, SCATTER_RETURN_SECONDS, SCATTER_STRENGTH, SPECTRUM_GAIN, createPushState, stepPush,
  INTRO_CAMERA_POSE, mixCameraPose, getAtlasLayout, getCameraPose, getCoinColor, getFittedFov, getInitialTier, getNextTier, getRayLayout, getScatterGrid, getVisibleSpan, intersectPrism,
  type PushState, type QualityTier,
} from './model'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, BEAM_CELL_FRAGMENT, BEAM_CELL_VERTEX, FAN_FRAGMENT, LIGHT_VERTEX,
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
/** Maior passo da simulação do sopro, em segundos: a mola fica estável mesmo com quadros lentos. */
const MAX_SCATTER_STEP = 1 / 30
/** Quanto o cursor parado leva para parar de soprar (amortecimento exponencial, por segundo). */
const POINTER_VELOCITY_DECAY = 14
/** Quanto o feixe avança além da face esquerda, em unidades da cena. */
const BEAM_OVERSHOOT = 0.9
/** Distância mínima à frente da câmera para um ponto do feixe ser projetado. */
const MIN_BEAM_DEPTH = 0.2
/** Normal da face esquerda do prisma (a de entrada do feixe), para fora. */
const ENTRY_FACE_NORMAL = new Vector3(-PRISM_HEIGHT, PRISM_SIDE / 2, 0).normalize()
/** Raio do impacto do feixe na face que ele toca (ponto quente e ondas), em unidades da cena. */
const IMPACT_RADIUS = 0.5
/** Amostras ao longo do feixe para achar onde ele cai sobre o vidro, e passos de bissecção depois. */
const IMPACT_SEARCH_STEPS = 32
const IMPACT_REFINE_STEPS = 10
const UP_AXIS = new Vector3(0, 1, 0)
const DEPTH_AXIS = new Vector3(0, 0, 1)

/** Impacto projetado numa face: centro e os dois raios, em px do buffer. */
interface ImpactFace { center: Vector2; axisU: Vector2; axisV: Vector2 }
const createImpactFace = (): ImpactFace => ({ center: new Vector2(), axisU: new Vector2(), axisV: new Vector2() })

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

export interface PrismSceneOptions { onFallback: () => void; onReady: () => void; isReduced: boolean }

export class PrismScene {
  readonly canvas = document.createElement('canvas')
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.05, 120)
  private tier: QualityTier
  private prism!: Mesh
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
  /** Materiais com uTime (feixe, leque, pontos). */
  private animated: ShaderMaterial[] = []
  /** Fim do feixe na grade do prisma: células que acendem até a face. */
  private beamGlyphs!: ShaderMaterial
  private beamPoints!: Points
  private beamStart = new Vector3(...BEAM_START)
  private beamEntry = new Vector3(...BEAM_ENTRY)
  /** Fim do feixe dentro do prisma: quando o giro recua a face, a luz ainda encosta nela. */
  private beamEnd = this.beamEntry.clone().add(this.beamEntry.clone().sub(this.beamStart).setLength(BEAM_OVERSHOOT))
  private projected = new Vector3()
  private beamPoint = new Vector3()
  private impactPoint = new Vector3()
  private facePoint = new Vector3()
  private faceNormal = new Vector3()
  private faceAxis = new Vector3()
  private rayDirection = new Vector3()
  private cameraLocal = new Vector3()
  private prismInverse = new Matrix4()
  private impactAtEntry = createImpactFace()
  private impactAtEdge = createImpactFace()
  private cameraSpace = new Vector3()
  /** Feixe e leque com a intensidade de cada um: apagam na abertura e acendem quando a câmera sai dela. */
  private lights: { material: ShaderMaterial; intensity: number }[] = []
  /** Abertura: 0 = prisma de frente no centro, sem luz; 1 = a cena da rolagem (ver setIntro). */
  private intro = 1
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

  /** Véu do lado do texto sobre toda a cena (ver VEIL_FRAGMENT). */
  private buildVeil() {
    this.veil = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: VEIL_FRAGMENT,
      uniforms: { uIsNarrow: { value: 0 }, uAmount: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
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
    // Sem máscara de profundidade na cena principal: ela cortava o halo do feixe na silhueta e o
    // prisma lia como um triângulo preto. O feixe chega à face já em glifos.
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
    this.beamPoints.geometry = geometry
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
  private createLightMaterial(fragmentShader: string, intensity: number, uniforms: Record<string, { value: unknown }> = {}) {
    const material = this.track(new ShaderMaterial({
      vertexShader: LIGHT_VERTEX,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: intensity }, ...uniforms },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }))
    this.animated.push(material)
    this.lights.push({ material, intensity })
    return material
  }

  private addLight<T extends Mesh | Points>(object: T): T {
    object.renderOrder = LIGHT_RENDER_ORDER
    this.scene.add(object)
    return object
  }

  /** Feixe de luz como células da grade do prisma (ver BEAM_CELL_VERTEX): mesma geometria, mesmo sopro. */
  private buildBeam() {
    this.beamGlyphs = this.track(new ShaderMaterial({
      vertexShader: BEAM_CELL_VERTEX,
      fragmentShader: BEAM_CELL_FRAGMENT,
      uniforms: {
        uPrism: { value: this.prismTarget.texture },
        uState: { value: null },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
        uFrom: { value: new Vector2() },
        uTo: { value: new Vector2() },
        uReach: { value: new Vector2() },
        uFacing: { value: 0 },
        uImpactCenter: { value: new Vector2() },
        uImpactAxisU: { value: new Vector2() },
        uImpactAxisV: { value: new Vector2() },
        uImpactAmount: { value: 0 },
        uTime: { value: 0 },
        uIntensity: { value: 1 },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }))
    this.animated.push(this.beamGlyphs)
    this.beamPoints = new Points(this.asciiPoints.geometry, this.beamGlyphs)
    this.beamPoints.frustumCulled = false
    this.glyphMaterials.push(this.beamGlyphs)
    this.addLight(this.beamPoints)
  }

  /** Ponta e começo do trecho em glifos, projetados em px do buffer (y para cima). */
  private placeBeamGlyphs(lightAmount: number) {
    const uniforms = this.beamGlyphs.uniforms
    const toBuffer = (point: Vector3, target: Vector2) => {
      this.projected.copy(point).project(this.camera)
      target.set((this.projected.x * 0.5 + 0.5) * this.drawingSize.x, (this.projected.y * 0.5 + 0.5) * this.drawingSize.y)
    }
    this.camera.updateMatrixWorld()
    // Só o trecho na frente da câmera vai para a tela: ponto atrás dela projeta espelhado, e nas
    // paradas das moedas (câmera à frente do prisma, olhando os raios) o feixe surgia solto no alto.
    const getDepth = (point: Vector3) => -this.cameraSpace.copy(point).applyMatrix4(this.camera.matrixWorldInverse).z
    const span = getVisibleSpan(getDepth(this.beamStart), getDepth(this.beamEnd), MIN_BEAM_DEPTH)
    if (!span) {
      uniforms.uIntensity!.value = 0
      return
    }
    const pointAt = (amount: number) => this.beamPoint.copy(this.beamStart).lerp(this.beamEnd, amount)
    toBuffer(pointAt(span.from), uniforms.uFrom!.value)
    // A ponta fica parada no mundo, um pouco além da face: o feixe não acompanha o prisma girando,
    // e a máscara do prisma (isOutside no shader) corta a luz onde a face estiver.
    toBuffer(pointAt(span.to), uniforms.uTo!.value)
    // Face de entrada virada para a câmera: a luz desenha por cima dela até o ponto de entrada.
    const entryAmount = this.beamStart.distanceTo(this.beamEntry) / this.beamStart.distanceTo(this.beamEnd)
    toBuffer(pointAt(MathUtils.clamp(entryAmount, span.from, span.to)), uniforms.uReach!.value)
    const facing = this.cameraSpace.copy(this.camera.position).sub(this.beamEntry).normalize().dot(ENTRY_FACE_NORMAL)
    const facingAmount = MathUtils.smoothstep(facing, 0.05, 0.2)
    uniforms.uFacing!.value = facingAmount
    this.placeImpact(facingAmount, span)
    uniforms.uIntensity!.value = lightAmount
  }

  /**
   * Impacto do feixe no prisma: centro e dois raios no plano da face tocada, que gira com o prisma,
   * projetados em px (na tela, uma elipse achatada pelo ângulo). A face é a que o feixe toca na tela:
   * a de entrada quando ela está à vista (a luz vai até o ponto de entrada) e, quando ela está de
   * costas, a face cuja borda corta o feixe (o primeiro ponto do feixe que cai sobre o vidro).
   */
  private placeImpact(facingAmount: number, span: { from: number; to: number }) {
    const uniforms = this.beamGlyphs.uniforms
    this.prism.updateMatrixWorld()
    this.prismInverse.copy(this.prism.matrixWorld).invert()
    // No espaço do prisma as faces são fixas: a câmera e o feixe vão para lá.
    const cameraLocal = this.cameraLocal.copy(this.camera.position).applyMatrix4(this.prismInverse)
    const castAt = (amount: number) => {
      this.rayDirection.copy(this.beamStart).lerp(this.beamEnd, amount).applyMatrix4(this.prismInverse).sub(cameraLocal)
      return intersectPrism(cameraLocal.toArray(), this.rayDirection.toArray())
    }
    let outside = span.from
    let covered = -1
    for (let index = 1; index <= IMPACT_SEARCH_STEPS; index++) {
      const amount = MathUtils.lerp(span.from, span.to, index / IMPACT_SEARCH_STEPS)
      if (castAt(amount)) {
        covered = amount
        break
      }
      outside = amount
    }
    const entry = this.impactAtEntry
    this.setImpactFace(this.impactPoint.set(...BEAM_ENTRY), this.faceNormal.copy(ENTRY_FACE_NORMAL), entry)
    const target = { center: uniforms.uImpactCenter!.value as Vector2, axisU: uniforms.uImpactAxisU!.value as Vector2, axisV: uniforms.uImpactAxisV!.value as Vector2 }
    if (covered < 0) {
      target.center.copy(entry.center)
      target.axisU.copy(entry.axisU)
      target.axisV.copy(entry.axisV)
      uniforms.uImpactAmount!.value = facingAmount
      return
    }
    for (let step = 0; step < IMPACT_REFINE_STEPS; step++) {
      const middle = (outside + covered) / 2
      if (castAt(middle)) covered = middle
      else outside = middle
    }
    const hit = castAt(covered)!
    const edge = this.impactAtEdge
    this.setImpactFace(this.impactPoint.copy(cameraLocal).addScaledVector(this.rayDirection, hit.distance), this.faceNormal.set(...hit.normal), edge)
    target.center.copy(edge.center).lerp(entry.center, facingAmount)
    target.axisU.copy(edge.axisU).lerp(entry.axisU, facingAmount)
    target.axisV.copy(edge.axisV).lerp(entry.axisV, facingAmount)
    uniforms.uImpactAmount!.value = 1
  }

  /** Projeta o impacto deitado numa face (ponto e normal no espaço do prisma): centro e raios em px. */
  private setImpactFace(pointLocal: Vector3, normal: Vector3, target: ImpactFace) {
    const toBuffer = (point: Vector3, output: Vector2) => {
      this.projected.copy(point).applyMatrix4(this.prism.matrixWorld).project(this.camera)
      output.set((this.projected.x * 0.5 + 0.5) * this.drawingSize.x, (this.projected.y * 0.5 + 0.5) * this.drawingSize.y)
    }
    toBuffer(pointLocal, target.center)
    // Raios no plano da face: nas faces do triângulo, x e y; nas laterais, a aresta e a profundidade.
    const up = Math.abs(normal.z) > 0.9 ? UP_AXIS : DEPTH_AXIS
    const axisU = this.faceAxis.crossVectors(up, normal).normalize()
    toBuffer(this.facePoint.copy(pointLocal).addScaledVector(axisU, IMPACT_RADIUS), target.axisU)
    target.axisU.sub(target.center)
    const axisV = axisU.crossVectors(normal, axisU)
    toBuffer(this.facePoint.copy(pointLocal).addScaledVector(axisV, IMPACT_RADIUS), target.axisV)
    target.axisV.sub(target.center)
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

  /**
   * Abertura (0..1): em 0 a câmera olha o prisma de frente, no centro, sem o feixe, o leque e o véu;
   * em 1 é a cena da rolagem. A página anima de 0 a 1 quando a landing entra.
   */
  setIntro(intro: number) {
    if (intro === this.intro) return
    this.intro = intro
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
    const pose = mixCameraPose(INTRO_CAMERA_POSE, getCameraPose(this.progress, this.camera.aspect), this.intro)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    // Com "reduzir movimento" o prisma não segue o cursor: fica na pose da parada.
    const pointerGoal = isAnimated && this.hasPointer ? this.pointerTarget : POINTER_REST
    this.pointerCurrent.lerp(pointerGoal, 1 - Math.exp(-deltaSeconds * POINTER_FOLLOW_RATE))
    // Na abertura o prisma fica reto: o balanço e o giro para o cursor entram junto com a cena.
    this.prism.rotation.y = (Math.sin(time * 0.35) * 0.06 + this.pointerCurrent.x * POINTER_TILT.y) * this.intro
    this.prism.rotation.x = (Math.sin(time * 0.23) * 0.03 - this.pointerCurrent.y * POINTER_TILT.x) * this.intro
    this.spectrumDepth.rotation.copy(this.prism.rotation)
    for (const material of this.animated) material.uniforms.uTime!.value = time
    this.liquidTime.value = time
    this.renderer.getDrawingBufferSize(this.drawingSize)
    this.veil.uniforms.uIsNarrow!.value = this.narrowQuery.matches ? 1 : 0
    // A luz e o véu acendem só no fim da saída da abertura, quando a câmera já está chegando.
    const lightAmount = Math.min(1, Math.max(0, (this.intro - 0.55) / 0.45))
    this.veil.uniforms.uAmount!.value = lightAmount
    for (const { material, intensity } of this.lights) material.uniforms.uIntensity!.value = intensity * lightAmount
    const pixelRatio = this.renderer.getPixelRatio()
    const cell = PRISM_CELL_PX[this.tier] * pixelRatio
    this.setScatterGrid(cell)
    for (const material of this.glyphMaterials) {
      material.uniforms.uResolution!.value.copy(this.drawingSize)
      material.uniforms.uCell!.value = cell
    }
    this.placeBeamGlyphs(lightAmount)
    // Cursor parado para de soprar logo; com "reduzir movimento" os glifos ficam em casa.
    if (now - this.lastPointerMoveTime > 40) this.pointerVelocity.multiplyScalar(Math.exp(-deltaSeconds * POINTER_VELOCITY_DECAY))
    const isScattering = isAnimated && !!this.scatterTargets
    for (const material of this.glyphMaterials) material.uniforms.uScatterAmount!.value = isScattering ? 1 : 0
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
