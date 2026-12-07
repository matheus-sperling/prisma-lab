// Cena 3D da landing com three.js: fundo preto sólido (#07080a), um feixe de luz branca (com pontos de luz
// correndo, os dados de mercado) desce até um prisma de metal líquido desenhado em ASCII e sai num
// leque de luz, também em ASCII e colorido, um raio por moeda. No espectro o mercado move o leque:
// cada raio brilha conforme a variação de 24 h da sua moeda (setRayChanges) e por ele correm os
// candles das últimas 24 h dela, como os pulsos do feixe (setRayCandles); a página põe as etiquetas
// ao longo dos raios e o cartão do raio sob o cursor onde a cena manda (onMarks). A rolagem move a câmera
// (setProgress), o prisma gira para o cursor e o cursor em movimento sopra os glifos (setPointer); tudo volta ao lugar, e o resto anda sozinho
// enquanto a aba está visível. Este é o único arquivo
// que importa o three: ele só é carregado por import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferGeometry, Color, DataTexture, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, FrontSide, HalfFloatType, Material, Matrix3, Matrix4, Mesh, MeshBasicMaterial,
  MathUtils, MeshPhysicalMaterial, NearestFilter, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, RGBAFormat, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Texture, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_LENGTH, BEAM_START, EXIT_FACE_V_OFFSET, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_COUNT,
  LIQUID_AMPLITUDE, MAX_POINTER_SPEED, POINTER_FOLLOW_RATE, POINTER_TILT, PRISM_CELL_PX,
  SCATTER_RADIUS_PX, SCATTER_RETURN_SECONDS, SCATTER_STRENGTH, SPECTRUM_GAIN,
  INTRO_CAMERA_POSE, mixCameraPose, getCameraPose, getEntryFaceContact, getEntryFaceVisibility, getExitFaceContact, getExitFaceVisibility, getFittedFov, getInitialTier, getNextTier, getRayLayout, getScatterGrid, getStopAnchor, getVisibleSpan,
  CANDLE_SLOTS, composeCandleTexels, getRayMarket,
  type CandleInput, type QualityTier, type RayMarket,
} from './model'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, BEAM_CELL_FRAGMENT, BEAM_CELL_VERTEX, FAN_FRAGMENT, LIGHT_VERTEX,
  SCATTER_SIMULATION_FRAGMENT, SPECTRUM_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, VEIL_FRAGMENT,
} from './shaders'

/** Busca do trecho de cada raio na frente da câmera, em unidades da cena a partir da saída. */
const RAY_SCAN_START = 1.5
const RAY_SCAN_GROWTH = 1.25
const RAY_FAR_DISTANCE = 45
/**
 * Etiquetas das maiores altas e quedas, escritas ao longo do raio: duas colunas alternadas (fração da
 * largura) para vizinhas não se encostarem, espaço que a etiqueta precisa à direita e margem de cima e de baixo (px CSS).
 */
const LABEL_COLUMNS_X = [0.6, 0.76]
const LABEL_WIDTH_PX = 190
const LABEL_EDGE_PX = 56
const LABELS_PER_SIDE = 3
/** Cursor a até esta distância (px CSS) do raio o escolhe; à esquerda desta fração da largura está o texto. */
const HOVER_RADIUS_PX = 9
const HOVER_MIN_X = 0.45
/** O mercado manda no leque ao chegar ao espectro e solta antes do teste (paradas, com rampa de meia parada). */
const MARKET_FADE_IN_STOP = 2.45
const MARKET_FADE_OUT_STOP = 3.6
const MARKET_FADE_STOPS = 0.45
const FRAME_SAMPLE = 90
const FAN_SEGMENTS = 96
/** Ordem de desenho: a luz (feixe, leque, pontos) depois do prisma. */
const LIGHT_RENDER_ORDER = 1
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
/** Base ortonormal local da face esquerda do prisma (a de entrada do feixe): normal para fora e dois eixos no plano dela. */
const ENTRY_FACE_NORMAL = new Vector3(-PRISM_HEIGHT, PRISM_SIDE / 2, 0).normalize()
const ENTRY_FACE_AXIS_U = new Vector3(0, 0, 1)
const ENTRY_FACE_AXIS_V = new Vector3(PRISM_SIDE / 2, PRISM_HEIGHT, 0).normalize()
/** Base ortonormal local da face direita do prisma (a de saída do espectro): normal para fora e dois eixos no plano dela. */
const EXIT_FACE_NORMAL = new Vector3(PRISM_HEIGHT, PRISM_SIDE / 2, 0).normalize()
const EXIT_FACE_AXIS_U = new Vector3(0, 0, 1)
const EXIT_FACE_AXIS_V = new Vector3(-PRISM_SIDE / 2, PRISM_HEIGHT, 0).normalize()
/** Meias-dimensões das faces laterais (profundidade em U, aresta inclinada em V), mantendo os impactos dentro delas. */
const ENTRY_FACE_HALF_EXTENT = new Vector2(PRISM_DEPTH / 2 - 0.05, PRISM_SIDE / 2 + 0.05)
const EXIT_FACE_HALF_EXTENT = new Vector2(PRISM_DEPTH / 2 - 0.05, PRISM_SIDE / 2 + 0.05)
/** Raio dos impactos na entrada e na saída (ponto quente e ondas), em unidades da cena. */
const IMPACT_RADIUS = 0.5
/** Micro-deslocamento da raiz do leque para fora da face direita, evitando z-fighting com spectrumDepth. */
const EXIT_FAN_NORMAL_EPSILON = 0.005
/** Direção central do leque de saída no plano do mundo, usada para orientar os glifos do núcleo de saída. */
const EXIT_CENTER_RAY_DIRECTION = new Vector3(Math.cos(RAY_BASE_ANGLE), Math.sin(RAY_BASE_ANGLE), 0)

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

/** Paradas que o foco destaca com mais do que o véu: o feixe (luz) e o vidro (prisma). No espectro, quem acende são as linhas de cotação. */
const LIGHT_STOP = 1
const PRISM_STOP = 2
/** Quanto o feixe e o vidro acendem na parada deles. */
const BEAM_HIGHLIGHT = 0.5
/** Foco mais fraco no celular, onde o texto já fica por cima da cena. */
const NARROW_FOCUS_SCALE = 0.5
/**
 * Ponto de um raio na tela, em px CSS do canvas (y para baixo), com o índice da moeda (ordem de
 * PORTFOLIO e dos raios) e o ângulo do raio ali (radianos, no sentido da tela).
 */
export interface SceneMark { index: number; x: number; y: number; angle: number }
/** O que a página desenha sobre o leque: opacidade geral 0..1, etiquetas das maiores altas e quedas e o raio sob o cursor. */
export interface SceneMarks { opacity: number; labels: SceneMark[]; hover: SceneMark | null }

export interface PrismSceneOptions { onFallback: () => void; onReady: () => void; onMarks?: (marks: SceneMarks) => void; isReduced: boolean }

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
  private beamDirection = new Vector3()
  /** Fim do feixe dentro do prisma: acompanha o centro da face de entrada e avança para dentro do vidro. */
  private beamEnd = new Vector3()
  /** Distância real do plano da face esquerda e da face direita até a origem (medidas na malha já com o chanfro). */
  private entryFaceOffset = PRISM_HEIGHT / 3
  private exitFaceOffset = PRISM_HEIGHT / 3
  private fan!: Mesh
  private fanMaterial!: ShaderMaterial
  private projected = new Vector3()
  private beamPoint = new Vector3()
  private entryHitWorld = new Vector3()
  private entryNormalWorld = new Vector3()
  private entryAxisUWorld = new Vector3()
  private entryAxisVWorld = new Vector3()
  private exitHitWorld = new Vector3()
  private exitNormalWorld = new Vector3()
  private exitAxisUWorld = new Vector3()
  private exitAxisVWorld = new Vector3()
  private exitRayTipWorld = new Vector3()
  private exitScreenOrigin = new Vector2()
  private exitScreenTip = new Vector2()
  private viewProjection = new Matrix4()
  private clipAxisU = new Vector4()
  private clipAxisV = new Vector4()
  private clipHit = new Vector4()
  private faceToClip = new Matrix3()
  private cameraSpace = new Vector3()
  /** Feixe e leque com a intensidade de cada um: apagam na abertura e acendem quando a câmera sai dela. */
  private lights: { material: ShaderMaterial; intensity: number }[] = []
  /** Abertura: 0 = prisma de frente no centro, sem luz; 1 = a cena da rolagem (ver setIntro). */
  private intro = 1
  private rays = getRayLayout(PORTFOLIO.length, RAY_SPREAD, RAY_BASE_ANGLE)
  /** Mercado no leque: um texel por raio, lido pelo shader do leque (ver FAN_FRAGMENT). */
  private rayData = new DataTexture(new Uint8Array(this.rays.length * 4), this.rays.length, 1, RGBAFormat)
  private rayMarket: RayMarket = getRayMarket(this.rays.map(() => null))
  private hoveredRay = -1
  /** Cada raio na tela é uma reta: dois pontos dela (px CSS) por raio, ou NaN se não aparece. */
  private rayLines = new Float32Array(this.rays.length * 4)
  private rayPoint = new Vector3()
  /** Candles das últimas 24 h de cada moeda, uma linha por raio (ver composeCandleTexels). */
  private candleData = new DataTexture(new Uint8Array(this.rays.length * CANDLE_SLOTS * 4), CANDLE_SLOTS, this.rays.length, RGBAFormat)
  private marks: SceneMarks = { opacity: 0, labels: [], hover: null }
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
  private onMarks?: (marks: SceneMarks) => void
  private hasMarks = false
  private focusPoint = new Vector3()
  private cssSize = new Vector2(1, 1)

  constructor({ onFallback, onReady, onMarks, isReduced }: PrismSceneOptions) {
    this.onFallback = onFallback
    this.onReady = onReady
    this.onMarks = onMarks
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
      uniforms: { uIsNarrow: { value: 0 }, uAmount: { value: 1 }, uFocus: { value: new Vector2(0.5, 0.5) }, uFocusStrength: { value: 0 }, uFocusAspect: { value: 1 } },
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
    const vertices = geometry.attributes.position!
    let maxEntryOffset = PRISM_HEIGHT / 3
    let maxExitOffset = PRISM_HEIGHT / 3
    for (let index = 0; index < vertices.count; index++) {
      const vertexX = vertices.getX(index)
      const vertexY = vertices.getY(index)
      const vertexZ = vertices.getZ(index)
      const entryOffset = vertexX * ENTRY_FACE_NORMAL.x + vertexY * ENTRY_FACE_NORMAL.y + vertexZ * ENTRY_FACE_NORMAL.z
      if (entryOffset > maxEntryOffset) maxEntryOffset = entryOffset
      const exitOffset = vertexX * EXIT_FACE_NORMAL.x + vertexY * EXIT_FACE_NORMAL.y + vertexZ * EXIT_FACE_NORMAL.z
      if (exitOffset > maxExitOffset) maxExitOffset = exitOffset
    }
    this.entryFaceOffset = maxEntryOffset
    this.exitFaceOffset = maxExitOffset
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
        uHighlight: { value: 0 },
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
        uPrism: { value: this.prismTarget.texture },
        uState: { value: null },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
        uGain: { value: SPECTRUM_GAIN },
        uTime: { value: 0 },
        uIntensity: { value: 1 },
        uExitImpactAmount: { value: 0 },
        uExitClipToFace: { value: new Matrix3() },
        uExitHalfExtent: { value: EXIT_FACE_HALF_EXTENT.clone() },
        uExitFaceVOffset: { value: EXIT_FACE_V_OFFSET },
        uExitImpactWorldRadius: { value: IMPACT_RADIUS },
        uExitDirection: { value: new Vector2(1, 0) },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }))
    this.animated.push(this.spectrumParticles)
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
        uWorldSpan: { value: new Vector4() },
        uBeamOverFace: { value: 0 },
        uImpactAmount: { value: 0 },
        uClipToFace: { value: new Matrix3() },
        uEntryHalfExtent: { value: ENTRY_FACE_HALF_EXTENT.clone() },
        uImpactWorldRadius: { value: IMPACT_RADIUS },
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

  /** Ponta e começo do trecho em glifos, projetados em px do buffer (y para cima), mais a homografia da face de entrada. */
  private placeBeamGlyphs(lightAmount: number) {
    const uniforms = this.beamGlyphs.uniforms
    const toBuffer = (point: Vector3, target: Vector2) => {
      this.projected.copy(point).project(this.camera)
      target.set((this.projected.x * 0.5 + 0.5) * this.drawingSize.x, (this.projected.y * 0.5 + 0.5) * this.drawingSize.y)
    }
    this.camera.updateMatrixWorld()
    this.prism.updateMatrixWorld()
    // Face de entrada no referencial atual do prisma: o feixe mira sempre o centro exato dela.
    this.entryNormalWorld.copy(ENTRY_FACE_NORMAL).applyQuaternion(this.prism.quaternion)
    this.entryAxisUWorld.copy(ENTRY_FACE_AXIS_U).applyQuaternion(this.prism.quaternion)
    this.entryAxisVWorld.copy(ENTRY_FACE_AXIS_V).applyQuaternion(this.prism.quaternion)
    const contact = getEntryFaceContact({
      beamStart: [this.beamStart.x, this.beamStart.y, this.beamStart.z],
      faceNormal: [this.entryNormalWorld.x, this.entryNormalWorld.y, this.entryNormalWorld.z],
      faceOffset: this.entryFaceOffset,
      cameraPosition: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
    })
    if (!contact) {
      uniforms.uIntensity!.value = 0
      uniforms.uBeamOverFace!.value = 0
      uniforms.uImpactAmount!.value = 0
      return
    }
    this.entryHitWorld.set(...contact.point)
    this.beamDirection.set(...contact.direction)
    // A ponta avança um pouco além do centro da face para a máscara do prisma cortar limpo quando a face está de costas.
    this.beamEnd.copy(this.entryHitWorld).addScaledVector(this.beamDirection, BEAM_OVERSHOOT)
    // Só o trecho na frente da câmera vai para a tela: ponto atrás dela projeta espelhado, e nas
    // paradas das moedas (câmera à frente do prisma, olhando os raios) o feixe surgia solto no alto.
    const getDepth = (point: Vector3) => -this.cameraSpace.copy(point).applyMatrix4(this.camera.matrixWorldInverse).z
    const span = getVisibleSpan(getDepth(this.beamStart), getDepth(this.beamEnd), MIN_BEAM_DEPTH)
    if (!span) {
      uniforms.uIntensity!.value = 0
      uniforms.uBeamOverFace!.value = 0
      uniforms.uImpactAmount!.value = 0
      return
    }
    const pointAt = (amount: number) => this.beamPoint.copy(this.beamStart).lerp(this.beamEnd, amount)
    const fromDepth = Math.max(getDepth(pointAt(span.from)), MIN_BEAM_DEPTH)
    toBuffer(this.beamPoint, uniforms.uFrom!.value)
    const toDepth = Math.max(getDepth(pointAt(span.to)), MIN_BEAM_DEPTH)
    toBuffer(this.beamPoint, uniforms.uTo!.value)
    // Coordenada no mundo ancorada no centro da face (= BEAM_LENGTH): nem rolagem nem cursor aceleram os pulsos.
    const totalLength = contact.distance + BEAM_OVERSHOOT
    const coordinateShift = BEAM_LENGTH - contact.distance
    const fromCoordinate = span.from * totalLength + coordinateShift
    const toCoordinate = span.to * totalLength + coordinateShift
    uniforms.uWorldSpan!.value.set(fromCoordinate / fromDepth, toCoordinate / toDepth, 1 / fromDepth, 1 / toDepth)
    const hitDepth = getDepth(this.entryHitWorld)
    const hitAmount = MathUtils.clamp(contact.distance / totalLength, span.from, span.to)
    toBuffer(pointAt(hitAmount), uniforms.uReach!.value)
    const visibility = getEntryFaceVisibility(contact.facing)
    uniforms.uBeamOverFace!.value = hitDepth >= MIN_BEAM_DEPTH ? visibility.beamOverFace : 0
    let impactAmount = hitDepth >= MIN_BEAM_DEPTH ? visibility.impactAmount : 0
    if (impactAmount > 0.001 && !this.computeClipToFace(this.entryAxisUWorld, this.entryAxisVWorld, this.entryHitWorld, uniforms.uClipToFace!.value as Matrix3)) {
      impactAmount = 0
    }
    uniforms.uImpactAmount!.value = impactAmount
    uniforms.uIntensity!.value = lightAmount
  }

  /** Homografia perspectiva do espaço de recorte (-1..1) para o plano (U, V) de uma face do prisma. */
  private computeClipToFace(axisU: Vector3, axisV: Vector3, origin: Vector3, target: Matrix3): boolean {
    this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    this.clipAxisU.set(axisU.x, axisU.y, axisU.z, 0).applyMatrix4(this.viewProjection)
    this.clipAxisV.set(axisV.x, axisV.y, axisV.z, 0).applyMatrix4(this.viewProjection)
    this.clipHit.set(origin.x, origin.y, origin.z, 1).applyMatrix4(this.viewProjection)
    this.faceToClip.set(
      this.clipAxisU.x, this.clipAxisV.x, this.clipHit.x,
      this.clipAxisU.y, this.clipAxisV.y, this.clipHit.y,
      this.clipAxisU.w, this.clipAxisV.w, this.clipHit.w,
    )
    if (Math.abs(this.faceToClip.determinant()) <= 1e-8) return false
    target.copy(this.faceToClip).invert()
    return true
  }

  /**
   * Ancora a origem do leque na superfície real da face direita girada e projeta o impacto 3D de
   * saída quando a face está aberta e à frente da câmera.
   */
  private placeExitImpact(lightAmount: number) {
    const uniforms = this.spectrumParticles.uniforms
    const toBuffer = (point: Vector3, target: Vector2) => {
      this.projected.copy(point).project(this.camera)
      target.set((this.projected.x * 0.5 + 0.5) * this.drawingSize.x, (this.projected.y * 0.5 + 0.5) * this.drawingSize.y)
    }
    this.camera.updateMatrixWorld()
    this.prism.updateMatrixWorld()
    this.exitNormalWorld.copy(EXIT_FACE_NORMAL).applyQuaternion(this.prism.quaternion)
    this.exitAxisUWorld.copy(EXIT_FACE_AXIS_U).applyQuaternion(this.prism.quaternion)
    this.exitAxisVWorld.copy(EXIT_FACE_AXIS_V).applyQuaternion(this.prism.quaternion)
    const contact = getExitFaceContact({
      faceNormal: [this.exitNormalWorld.x, this.exitNormalWorld.y, this.exitNormalWorld.z],
      faceAxisV: [this.exitAxisVWorld.x, this.exitAxisVWorld.y, this.exitAxisVWorld.z],
      faceOffset: this.exitFaceOffset,
      faceVOffset: EXIT_FACE_V_OFFSET,
      cameraPosition: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
    })
    this.exitHitWorld.set(...contact.point)
    // Raiz do leque presa à face direita chanfrada e girada, um fio para fora para não brigar com spectrumDepth.
    this.fan.position.copy(this.exitHitWorld).addScaledVector(this.exitNormalWorld, EXIT_FAN_NORMAL_EPSILON)
    ;(this.fanMaterial.uniforms.uExit!.value as Vector2).set(this.fan.position.x, this.fan.position.y)
    const getDepth = (point: Vector3) => -this.cameraSpace.copy(point).applyMatrix4(this.camera.matrixWorldInverse).z
    const exitDepth = getDepth(this.exitHitWorld)
    const visibility = getExitFaceVisibility(contact.facing)
    let impactAmount = exitDepth >= MIN_BEAM_DEPTH ? visibility.impactAmount : 0
    if (impactAmount > 0.001 && !this.computeClipToFace(this.exitAxisUWorld, this.exitAxisVWorld, this.exitHitWorld, uniforms.uExitClipToFace!.value as Matrix3)) {
      impactAmount = 0
    }
    // Sentido do raio central do leque na tela: orienta o núcleo de saída.
    const direction = uniforms.uExitDirection!.value as Vector2
    direction.set(1, 0)
    this.exitRayTipWorld.copy(this.exitHitWorld).add(EXIT_CENTER_RAY_DIRECTION)
    if (exitDepth >= MIN_BEAM_DEPTH && getDepth(this.exitRayTipWorld) >= MIN_BEAM_DEPTH) {
      toBuffer(this.exitHitWorld, this.exitScreenOrigin)
      toBuffer(this.exitRayTipWorld, this.exitScreenTip)
      direction.subVectors(this.exitScreenTip, this.exitScreenOrigin)
      if (direction.lengthSq() > 1e-6) direction.normalize()
      else direction.set(1, 0)
    }
    uniforms.uExitImpactAmount!.value = impactAmount
    uniforms.uIntensity!.value = lightAmount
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
      return [Math.cos(angle) * RAY_LENGTH, Math.sin(angle) * RAY_LENGTH, 0]
    }
    for (let index = 0; index < FAN_SEGMENTS; index++) {
      positions.push(0, 0, 0, ...pointAt(index / FAN_SEGMENTS), ...pointAt((index + 1) / FAN_SEGMENTS))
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
      uRayData: { value: this.rayData },
      uRayCount: { value: this.rays.length },
      // Os raios ocupam RAY_SPREAD no meio do leque, que abre 12% a mais.
      uRayMargin: { value: (1 - RAY_SPREAD / fanSpread) / 2 },
      uDataAmount: { value: 0 },
      uCandleData: { value: this.candleData },
    })
    this.track(this.rayData)
    this.track(this.candleData)
    this.candleData.magFilter = NearestFilter
    this.candleData.minFilter = NearestFilter
    this.rayData.magFilter = NearestFilter
    this.rayData.minFilter = NearestFilter
    const fan = new Mesh(geometry, material)
    fan.position.set(...RAY_EXIT)
    fan.frustumCulled = false
    this.fan = fan
    this.fanMaterial = material
    this.spectrumScene.add(fan)
  }

  /**
   * Variação de 24 h de cada moeda, na ordem dos raios (`null` = sem cotação ainda). Vira o brilho e
   * a cor de cada raio no leque e escolhe as maiores altas e quedas para as etiquetas.
   */
  setRayChanges(changes: readonly (number | null)[]) {
    this.rayMarket = getRayMarket(changes, LABELS_PER_SIDE)
    this.writeRayData()
    this.needsRender = true
    this.requestFrame()
  }

  /** Candles de hora em hora das últimas 24 h de cada moeda, na ordem dos raios (`null` = ainda sem). */
  setRayCandles(series: readonly (readonly CandleInput[] | null)[]) {
    ;(this.candleData.image.data as Uint8Array).set(composeCandleTexels(series))
    this.candleData.needsUpdate = true
    this.needsRender = true
    this.requestFrame()
  }

  private writeRayData() {
    const data = this.rayData.image.data as Uint8Array
    const { strengths, isUp, hasData } = this.rayMarket
    for (let index = 0; index < this.rays.length; index++) {
      data[index * 4] = Math.round((strengths[index] ?? 0) * 255)
      data[index * 4 + 1] = isUp[index] ? 255 : 0
      data[index * 4 + 2] = index === this.hoveredRay ? 255 : 0
      data[index * 4 + 3] = hasData[index] ? 255 : 0
    }
    this.rayData.needsUpdate = true
  }

  /**
   * Cada raio projetado na tela é uma reta. Guarda dois pontos dela, ambos na frente da câmera (o
   * começo do raio pode ficar atrás dela): o primeiro achado andando pelo raio e um bem mais longe.
   */
  private projectRays(width: number, height: number) {
    // A raiz do leque acompanha a face de saída do prisma girado (placeExitImpact).
    const exit = this.fan.position
    this.camera.updateMatrixWorld()
    this.rays.forEach((ray, index) => {
      const direction = new Vector3(...ray.direction)
      const project = (distance: number) => this.rayPoint.copy(exit).addScaledVector(direction, distance).project(this.camera).z < 1
      let start = Number.NaN
      for (let distance = RAY_SCAN_START; distance < RAY_FAR_DISTANCE; distance *= RAY_SCAN_GROWTH) {
        if (project(distance)) {
          start = distance * RAY_SCAN_GROWTH
          break
        }
      }
      const offset = index * 4
      if (!Number.isFinite(start) || !project(start)) {
        this.rayLines.fill(Number.NaN, offset, offset + 4)
        return
      }
      this.rayLines[offset] = (this.rayPoint.x * 0.5 + 0.5) * width
      this.rayLines[offset + 1] = (0.5 - this.rayPoint.y * 0.5) * height
      project(Math.max(RAY_FAR_DISTANCE, start * 2))
      this.rayLines[offset + 2] = (this.rayPoint.x * 0.5 + 0.5) * width
      this.rayLines[offset + 3] = (0.5 - this.rayPoint.y * 0.5) * height
    })
  }

  /** Ângulo do raio `index` na tela (radianos, y para baixo), virado para o texto nunca ficar de cabeça para baixo. */
  private getRayAngle(index: number) {
    const offset = index * 4
    const angle = Math.atan2(this.rayLines[offset + 3]! - this.rayLines[offset + 1]!, this.rayLines[offset + 2]! - this.rayLines[offset]!)
    if (angle > Math.PI / 2) return angle - Math.PI
    return angle < -Math.PI / 2 ? angle + Math.PI : angle
  }

  /** Altura do raio `index` na tela na coluna `x` (px CSS), ou NaN se o trecho visível dele não passa por ali. */
  private getRayY(index: number, x: number) {
    const offset = index * 4
    const x1 = this.rayLines[offset]!
    const y1 = this.rayLines[offset + 1]!
    const x2 = this.rayLines[offset + 2]!
    const y2 = this.rayLines[offset + 3]!
    if (!Number.isFinite(x1) || Math.abs(x2 - x1) < 1e-3 || (x - x1) * (x - x2) > 0) return Number.NaN
    return y1 + (x - x1) * (y2 - y1) / (x2 - x1)
  }

  /**
   * O mercado no leque: quanto o dado manda no shader, as etiquetas das maiores altas e quedas (na
   * ponta dos raios delas, afastadas o mínimo para não se sobrepor) e o raio sob o cursor, que acende.
   * No celular não há etiquetas nem cursor: o texto fica por cima da cena.
   */
  private placeMarks() {
    const width = this.canvas.clientWidth || 1
    const height = this.canvas.clientHeight || 1
    const stop = this.progress * (STOP_COUNT - 1)
    const lightAmount = Math.min(1, Math.max(0, (this.intro - 0.55) / 0.45))
    const visibility = Math.max(0, Math.min(1, (stop - MARKET_FADE_IN_STOP) / MARKET_FADE_STOPS + 1, (MARKET_FADE_OUT_STOP - stop) / MARKET_FADE_STOPS + 1)) * lightAmount
    const hasData = this.rayMarket.hasData.some(Boolean)
    this.fanMaterial.uniforms.uDataAmount!.value = hasData ? visibility : 0
    const marks = this.marks
    marks.opacity = this.narrowQuery.matches || !hasData ? 0 : visibility
    marks.labels = []
    let hovered = -1
    if (marks.opacity > 0) {
      this.projectRays(width, height)
      // Cada etiqueta fica em cima do próprio raio, no ângulo dele; vizinhas alternam de coluna.
      this.rayMarket.labeled.forEach((index, order) => {
        const x = Math.min(width * LABEL_COLUMNS_X[order % LABEL_COLUMNS_X.length]!, width - LABEL_WIDTH_PX)
        const y = this.getRayY(index, x)
        if (!Number.isFinite(y) || y < LABEL_EDGE_PX || y > height - LABEL_EDGE_PX) return
        marks.labels.push({ index, x, y, angle: this.getRayAngle(index) })
      })
      if (this.hasPointer && this.pointerClient.x > width * HOVER_MIN_X) {
        let nearest = HOVER_RADIUS_PX
        for (let index = 0; index < this.rays.length; index++) {
          const distance = Math.abs(this.getRayY(index, this.pointerClient.x) - this.pointerClient.y)
          if (distance < nearest) {
            nearest = distance
            hovered = index
          }
        }
      }
    }
    marks.hover = hovered >= 0 ? { index: hovered, x: this.pointerClient.x, y: this.getRayY(hovered, this.pointerClient.x), angle: this.getRayAngle(hovered) } : null
    if (hovered !== this.hoveredRay) {
      this.hoveredRay = hovered
      this.writeRayData()
    }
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
    this.cssSize.set(width, height)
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
    // Com "reduzir movimento" a cena não anda sozinha, mas o raio sob o cursor ainda precisa acender.
    if (this.isReduced && this.marks.opacity > 0) {
      this.needsRender = true
      this.requestFrame()
    }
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
    const focus = this.placeFocus(lightAmount)
    const getFocus = (stop: number) => focus?.stop === stop ? focus.strength : 0
    this.placeBeamGlyphs(lightAmount)
    this.beamGlyphs.uniforms.uIntensity!.value *= 1 + getFocus(LIGHT_STOP) * BEAM_HIGHLIGHT
    this.asciiParticles.uniforms.uHighlight!.value = getFocus(PRISM_STOP)
    this.placeExitImpact(lightAmount)
    // Cursor parado para de soprar logo; com "reduzir movimento" os glifos ficam em casa.
    if (now - this.lastPointerMoveTime > 40) this.pointerVelocity.multiplyScalar(Math.exp(-deltaSeconds * POINTER_VELOCITY_DECAY))
    const isScattering = isAnimated && !!this.scatterTargets
    for (const material of this.glyphMaterials) material.uniforms.uScatterAmount!.value = isScattering ? 1 : 0
    this.placeMarks()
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
    this.reportMarks()
    this.needsRender = false
    if (isAnimated) this.measure(now)
    if (isAnimated) this.requestFrame()
  }

  /**
   * Foco da parada atual: projeta o ponto que ela descreve e manda ao véu, que escurece o resto da
   * cena em volta. Some fora do quadro, atrás da câmera e enquanto a abertura não acendeu a luz.
   */
  private placeFocus(lightAmount: number): { stop: number; strength: number } | null {
    const uniforms = this.veil.uniforms
    const anchor = getStopAnchor(this.progress)
    uniforms.uFocusStrength!.value = 0
    if (!anchor || lightAmount <= 0) return null
    this.focusPoint.set(...anchor.point).project(this.camera)
    const { x, y, z } = this.focusPoint
    if (z > 1 || Math.abs(x) > 1 || Math.abs(y) > 1) return null
    const strength = anchor.strength * lightAmount
    ;(uniforms.uFocus!.value as Vector2).set(x * 0.5 + 0.5, y * 0.5 + 0.5)
    uniforms.uFocusAspect!.value = this.cssSize.x / Math.max(1, this.cssSize.y)
    uniforms.uFocusStrength!.value = strength * (this.narrowQuery.matches ? NARROW_FOCUS_SCALE : 1)
    return { stop: anchor.stop, strength }
  }

  /** Avisa a página das etiquetas e do raio sob o cursor no quadro; apagado, avisa uma vez só. */
  private reportMarks() {
    if (!this.onMarks) return
    const hasMarks = this.marks.opacity > 0
    if (!hasMarks && !this.hasMarks) return
    this.hasMarks = hasMarks
    this.onMarks(this.marks)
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
