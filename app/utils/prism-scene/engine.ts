// Cena 3D da landing com three.js: fundo preto sólido (#07080a), um feixe de luz branca (com pontos de luz
// correndo, os dados de mercado) desce até um prisma de metal líquido desenhado em ASCII e sai num
// leque de luz, também em ASCII e colorido, um raio por moeda. No espectro o mercado move o leque:
// cada raio brilha conforme a variação de 24 h da sua moeda (setRayChanges) e por ele correm os
// candles das últimas 24 h dela, como os pulsos do feixe (setRayCandles); todas as 40 moedas exibem
// sigla e variação de 24 h dentro do próprio leque em WebGL — com hierarquia visual entre as 6 maiores
// altas/quedas em destaque e as demais 34 secundárias mais sutis (com máscara O(1) na grade ASCII e sopro do cursor) — enquanto a página só mostra
// o cartão do raio sob o cursor (onMarks). A rolagem move a câmera (setProgress), o prisma gira para
// os glifos (setPointer); tudo volta ao lugar, e o resto anda sozinho enquanto a aba está visível.
// Este é o único arquivo que importa o three: ele só é carregado por import dinâmico na landing, nunca no pacote comum.
import type { Camera, IUniform } from 'three'
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferGeometry, CanvasTexture, Color, CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage,
  ExtrudeGeometry, Float32BufferAttribute, FloatType, FrontSide, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  LinearFilter, LinearMipmapLinearFilter, Material, Matrix3, Matrix4, MaxEquation, Mesh, MeshBasicMaterial,
  MathUtils, MeshPhysicalMaterial, NearestFilter, NoBlending, OneFactor, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, RedFormat, RGBAFormat, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Texture, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_LENGTH, BEAM_START, EXIT_FACE_V_OFFSET, PRISM_BEVEL, PRISM_DEPTH, PRISM_FACE_CORNERS, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_ANCHORS, STOP_COUNT,
  LIQUID_AMPLITUDE, MAX_POINTER_SPEED, MAX_RAY_LABELS, POINTER_FOLLOW_RATE, POINTER_TILT, PRISM_CELL_PX,
  SCATTER_RADIUS_PX, SCATTER_RETURN_SECONDS, SCATTER_STRENGTH, SPECTRUM_GAIN,
  INTRO_CAMERA_POSE, getTerrainPresence, mixCameraPose, getCameraPose, getEntryFaceContact, getEntryFaceVisibility, getExitFaceContact, getExitFaceVisibility, getExitClearAmount, getFittedFov, getInitialTier, getNextTier, getRayLayout, getScatterGrid, getStopAnchor, getVisibleSpan,
  CANDLE_SLOTS, composeCandleTexels, composeFixedRayAnchors, getRayMarket,
  type CandleInput, type QualityTier, type RayLabelTier, type RayMarket,
} from './model'
import {
  MAX_LABEL_GLYPH_INSTANCES, RAY_LABEL_CAPSULE_HEIGHT_PX, RAY_LABEL_FONT_SIZE_PX, RAY_LABEL_HORIZONTAL_PADDING_PX, RAY_LABEL_QUAD_SCALE,
  RAY_LABEL_SECONDARY_CAPSULE_HEIGHT_PX, RAY_LABEL_SECONDARY_FONT_SIZE_PX, RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX,
  STAGE_LABEL_CAPSULE_HEIGHT_PX, STAGE_LABEL_FONT_SIZE_PX,
  STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX, STAGE_LABEL_SECONDARY_FONT_SIZE_PX,
  composeRayLabelGlyphs, composeStageLabelGlyphs, getRayLabelEmphasis, getRayLabelInk, getStageLabelInk, renderRayLabelAtlasCanvas,
  type RayLabelGlyphTone,
} from './ray-label-atlas'
import {
  CHART_CELL_PX, COMPLETE_STAGE_REVEAL, DEFAULT_STAGE_REVEAL, IDLE_TEST_PLAYBACK, RULE_BARS, RULE_BURST_SPEED_PX, RULE_PLOT_MAX_U, RULE_PLOT_MIN_U, RULE_PRICE_MAX_V, RULE_PRICE_MIN_V,
  STILL_TEST_PLAYBACK, TEST_COMPACT_WIDTH_PX, TEST_HISTORY_BARS, TEST_HISTORY_MAX_U, TEST_HISTORY_MIN_U,
  composeBeamAsciiRect, composePrismAsciiRect, composeRuleAsciiData, composeTestLensAsciiData, composeTestLensLabels,
  getChartCell, getRuleBurst, getRulePlaybackFrame, getRulePlotU, getTestLensPlaybackFrame, getTestLiveColorTarget, getTestPointerMood,
  resolveTestTickWaveDirection, shouldStartTestTickWave, stepTestLiveBias,
  type AsciiStageRect, type RulePlaybackFrame, type ScreenPoint, type StageLabelSpec, type StageRevealPatch, type StageRevealState,
  type TestLensAsciiData, type TestLensPlaybackFrame, type TestLiveMarketSnapshot,
} from './stage-ascii'
import { CHROME_FRAME_COUNT, LOADER_CENTER_DROP_RATIO, LOADER_FIRST_LANDING_SECONDS, LOADER_JOIN_SECONDS, LOADER_SILHOUETTE_SCALE, composeLoaderLayout, getChromeGrid, getIntroTriangleHeight, type LoaderChrome } from '../prism-loader'
import { createGpuProbe, waitForProgramLink } from '../shader-program'

/** Aquecimento: a cena é desenhada escondida até um quadro voltar da placa de vídeo abaixo disto. */
const WARM_FRAME_MS = 40
/** Num aparelho lento demais para isso, a abertura segue assim mesmo. */
const WARM_MAX_FRAMES = 6

/** Replay parado antes da GSAP liberar: gráfico inteiro aceso, sem sinais. */
const IDLE_RULE_PLAYBACK: Readonly<RulePlaybackFrame> = { headU: 1, fade: 1, sellAge: -1, buyAge: -1, cycleIndex: -1 }
/** "Reduzir movimento": os dois sinais acesos e parados, sem cursor nem flash. */
const STILL_RULE_PLAYBACK: Readonly<RulePlaybackFrame> = { headU: 1, fade: 1, sellAge: 99, buyAge: 99, cycleIndex: -1 }
/** Cor e decaimento do flash da face do prisma a cada sinal (venda vermelha, compra verde-limão). */
const RULE_SELL_FLASH = [1.0, 0.06, 0.14] as const
const RULE_BUY_FLASH = [0.36, 1.0, 0.06] as const
/** Quanto tempo os grãos arremessados guardam a cor do sinal enquanto voltam para casa. */
const RULE_GRAIN_TINT_SECONDS = 2.2
const RULE_FLASH_DECAY_SECONDS = 0.6
/** Velocidade do anel de cor depois que a explosão termina (mesma da onda de choque). */
const RULE_FLASH_RING_SPEED_PX = RULE_BURST_SPEED_PX
/** Tempo para a mira e o rótulo de um sinal acenderem depois que o cursor cruza a barra. */
const RULE_SIGNAL_RISE_SECONDS = 0.18
import { CHART_VERTEX, RULE_CHART_FRAGMENT, TEST_CHART_FRAGMENT } from './chart-shaders'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, BEAM_CELL_FRAGMENT, BEAM_CELL_VERTEX, FAN_FRAGMENT,
  LABEL_GLYPH_FRAGMENT, LABEL_GLYPH_VERTEX, LABEL_MASK_FRAGMENT, LABEL_MASK_VERTEX, LIGHT_VERTEX,
  SCATTER_SIMULATION_FRAGMENT, SPECTRUM_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, VEIL_FRAGMENT,
} from './shaders'
import { TERRAIN_FIELD_FRAGMENT, TERRAIN_GLYPH_FRAGMENT } from './terrain-shaders'

/** Busca do trecho de cada raio na frente da câmera, em unidades da cena a partir da saída. */
const RAY_SCAN_START = 1.5
const RAY_SCAN_GROWTH = 1.25
const RAY_FAR_DISTANCE = 45
/** Quantidade de moedas em destaque completo por lado (3 maiores altas e 3 maiores quedas). */
const FEATURED_LABELS_PER_SIDE = 3
/** Quatro números por raio projetado para detecção de hover: x1, y1, x2, y2 (px CSS). */
const RAY_LINE_STRIDE = 4
/** Rapidez com que uma moeda que entra ou sai do Top 6 muda de peso visual no mesmo ponto 3D (por segundo). */
const FEATURED_BLEND_RATE = 7
/** Passo 3D ao longo do raio usado para medir a tangente exata na projeção perspectiva. */
const LABEL_TANGENT_STEP = 0.5
/** Margem generosa fora da tela (px CSS) para as etiquetas saírem suavemente pelas bordas sem sumir de golpe. */
const LABEL_CULL_MARGIN_PX = 220
/** Cursor a até esta distância (px CSS) do raio o escolhe; à esquerda desta fração da largura está o texto. */
const HOVER_RADIUS_PX = 9
const HOVER_MIN_X = 0.45
/**
 * O mercado manda no leque exclusivamente em #espectro: zera antes de 2,42 (fora de #prisma, que
 * termina em 2,40) e antes de 3,58 (fora de #teste, que começa em 3,60), mantendo 100% em 2,70..3,30.
 */
const MARKET_FADE_IN_STOP = 2.70
const MARKET_FADE_OUT_STOP = 3.30
const MARKET_FADE_STOPS = 0.28
const FRAME_SAMPLE = 90
const FAN_SEGMENTS = 96
/** Ordem de desenho: relevo do fundo -> prisma -> luz do feixe e do leque -> gráficos das paradas -> etiquetas luminosas no leque -> véu do texto. */
const TERRAIN_RENDER_ORDER = -1
const PRISM_RENDER_ORDER = 0
const LIGHT_RENDER_ORDER = 1
const CHART_RENDER_ORDER = 1.5
const LABEL_RENDER_ORDER = 2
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
/** Área em volta da saída da luz em que o cromo escurece: em raios do impacto, e no mínimo em células. */
const EXIT_CLEAR_RADIUS_SCALE = 1.4
const EXIT_CLEAR_MIN_CELLS = 6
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
/** Parada do teste: linha do tempo gravada em ASCII diretamente no leque. */
const TEST_STOP = 4
/** Quanto o leque acende no pulso do sinal (multiplica a intensidade) e quanto tempo ele leva para apagar. */
const RAY_FLASH_GAIN = 0.9
const RAY_FLASH_DECAY_SECONDS = 0.9
/** O que a página recebe da cena: opacidade do leque das 40 moedas (0..1) e o raio sob o cursor. */
export interface SceneMarks { opacity: number; hover: SceneMark | null }

export interface PrismSceneOptions { onFallback: () => void; onReady: (chrome?: LoaderChrome) => void; onMarks?: (marks: SceneMarks) => void; isReduced: boolean }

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
  /** Relevo do fundo: um pixel por célula da grade, calculado nesta cena; os glifos leem da textura. */
  private terrainScene = new Scene()
  private terrainTarget = new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false })
  private terrainField!: ShaderMaterial
  private terrainGlyphs!: Mesh<PlaneGeometry, ShaderMaterial>
  /** Camadas que compartilham a grade de glifos e o sopro do cursor (prisma, leque, feixe, etiquetas e relevo). */
  private glyphMaterials: ShaderMaterial[] = []
  /** Simulação do sopro: dois alvos (um texel por célula) que se alternam a cada quadro. */
  private scatterTargets: [WebGLRenderTarget, WebGLRenderTarget] | undefined
  /**
   * Explosão do sinal de #prisma numa simulação à parte, lida só pelos glifos do prisma: assim, se a
   * página rolar enquanto os grãos voltam, o leque, o feixe e as etiquetas não herdam o deslocamento.
   */
  private burstTargets: [WebGLRenderTarget, WebGLRenderTarget] | undefined
  /** Origem xy, raio da frente e aceleração da explosão atual (px do buffer); w = 0 sem explosão. */
  private ruleBurst = new Vector4()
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
  /** O cromo que acende onde os símbolos do loading pousam (0 = nada aceso, 1 = prisma inteiro). */
  private assemble = 1
  private rays = getRayLayout(PORTFOLIO.length, RAY_SPREAD, RAY_BASE_ANGLE)
  /** Distância 3D fixa de cada moeda ao longo do seu raio, calculada uma única vez (nunca se re-empacota). */
  private readonly rayAnchorDistances = composeFixedRayAnchors(this.rays)
  /** Transição suave 0..1 de cada moeda entre sigla secundária e destaque completo, sempre no mesmo ponto 3D. */
  private featuredBlend = new Float32Array(this.rays.length)
  private hasInitializedFeaturedBlend = false
  /** Mercado no leque: um texel por raio, lido pelo shader do leque (ver FAN_FRAGMENT). */
  private rayData = new DataTexture(new Uint8Array(this.rays.length * 4), this.rays.length, 1, RGBAFormat)
  private rayMarket: RayMarket = getRayMarket(this.rays.map(() => null))
  private rayChangeValues: (number | null)[] = this.rays.map(() => null)
  private hoveredRay = -1
  /** Cada raio projetado na tela guarda dois pontos (px CSS) para o hover do cursor. */
  private rayLines = new Float32Array(this.rays.length * RAY_LINE_STRIDE)
  private rayPoint = new Vector3()
  private rayDirection = new Vector3()
  private labelAnchorWorld = new Vector3()
  private labelTipWorld = new Vector3()
  /** Candles das últimas 24 h de cada moeda, uma linha por raio (ver composeCandleTexels). */
  private candleData = new DataTexture(new Uint8Array(this.rays.length * CANDLE_SLOTS * 4), CANDLE_SLOTS, this.rays.length, RGBAFormat)
  /** Etiquetas integradas ao leque em WebGL: atlas de 2 canais e quads instanciados por caractere. */
  private labelAtlas?: CanvasTexture
  private labelAdvanceRatio = 0.62
  private labelGeometry!: InstancedBufferGeometry
  private labelMaterial!: ShaderMaterial
  private labelMesh!: Mesh
  private labelHomeData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 2)
  private labelAxisData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 2)
  private labelSizeData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 2)
  private labelUvData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 4)
  private labelInkData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 3)
  private labelPulseData = new Float32Array(MAX_LABEL_GLYPH_INSTANCES * 4)
  private labelHomeAttribute!: InstancedBufferAttribute
  private labelAxisAttribute!: InstancedBufferAttribute
  private labelSizeAttribute!: InstancedBufferAttribute
  private labelUvAttribute!: InstancedBufferAttribute
  private labelInkAttribute!: InstancedBufferAttribute
  private labelPulseAttribute!: InstancedBufferAttribute
  /** Máscara O(1) das até 40 cápsulas das moedas no leque (recorte + filamento do raio). */
  private labelMaskScene = new Scene()
  private labelMaskTarget = new WebGLRenderTarget(1, 1, {
    minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false,
  })
  private labelMaskGeometry!: InstancedBufferGeometry
  private labelMaskMaterial!: ShaderMaterial
  private labelMaskMesh!: Mesh
  private labelMaskCenterData = new Float32Array(MAX_RAY_LABELS * 2)
  private labelMaskAxisData = new Float32Array(MAX_RAY_LABELS * 2)
  private labelMaskMetricsData = new Float32Array(MAX_RAY_LABELS * 4)
  private labelMaskCenterAttribute!: InstancedBufferAttribute
  private labelMaskAxisAttribute!: InstancedBufferAttribute
  private labelMaskMetricsAttribute!: InstancedBufferAttribute
  private marks: SceneMarks = { opacity: 0, hover: null }
  /** Dados e texturas das ilustrações ASCII nativas (#prisma e #teste). */
  private readonly ruleAscii = composeRuleAsciiData()
  private testLens: TestLensAsciiData = composeTestLensAsciiData()
  private ruleDataTexture = new DataTexture(this.ruleAscii.texels, this.ruleAscii.width, 1, RGBAFormat, FloatType)
  private ruleCandleTexture = new DataTexture(this.ruleAscii.candleTexels, RULE_BARS, 1, RGBAFormat, FloatType)
  private testDataTexture = new DataTexture(this.testLens.historyTexels, this.testLens.historyWidth, this.testLens.historyHeight, RGBAFormat, FloatType)
  private testTicksTexture = new DataTexture(this.testLens.tickTexels, this.testLens.tickWidth, 1, RedFormat, FloatType)
  /** Gráficos das paradas em símbolos finos, por cima do prisma e do leque; só o da parada atual aparece. */
  private ruleChart!: Mesh<PlaneGeometry, ShaderMaterial>
  private testChart!: Mesh<PlaneGeometry, ShaderMaterial>
  private stageReveal: StageRevealState = { ...DEFAULT_STAGE_REVEAL }
  private ruleStageRect: AsciiStageRect = { minX: 0, minY: 0, width: 0, height: 0 }
  private testStageRect: AsciiStageRect = { minX: 0, minY: 0, width: 0, height: 0 }
  private activeStageStop = -1
  private rulePlaybackStartTime = -1
  private rulePlaybackFrame: RulePlaybackFrame = { ...IDLE_RULE_PLAYBACK }
  private testPlaybackStartTime = -1
  private testPlaybackFrame: TestLensPlaybackFrame = { ...IDLE_TEST_PLAYBACK }
  private testTickFlashSigned = 0
  private testTickWaveDirection: -1 | 1 = 1
  private testLiveBias = 1
  private testPointerMood = 1
  private testPointerEnergy = 0
  private testLastTickTime = 0
  private testLastTickSceneTime = -10
  private lastBuyFlashCycle = -1
  private activeStageStrength = 0
  private stagePoint = new Vector3()
  private rayFlash = 0
  private isDisposed = false
  private progress = 0
  private isReduced: boolean
  private isVisible = !document.hidden
  private isPaused = false
  private frame = 0
  /** Já compilou, desenhou aquecida e avisou a página (ver prepare). */
  private isReady = false
  private gpuProbe = createGpuProbe()
  private startTime = performance.now()
  private lastFrameTime = 0
  private frameTimes: number[] = []
  private needsRender = true
  private observer?: ResizeObserver
  private disposables: { dispose: () => void }[] = []
  private onFallback: () => void
  private onReady: (chrome?: LoaderChrome) => void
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
    // Perguntar pelos erros de cada shader segura a página até ele compilar: compileShaders confere
    // todos juntos no fim.
    this.renderer.debug.checkShaderErrors = import.meta.dev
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
    this.buildRayLabels()
    this.buildTerrain()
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
      // Para onde as faces laterais e a de trás refletem ao longo da rolagem (a da frente não chega
      // a elas): sem estas, essas faces só refletem o fundo escuro e a textura do metal some nelas.
      // Face direita vista de frente, na abertura e na autoria: reflete atrás do prisma, à direita.
      { size: [1.2, 8], position: [2.4, 1.5, -9.5], color: '#ffffff', intensity: 2 },
      // Face esquerda, enquanto a câmera sobe pelo feixe: reflete para trás e para cima, à esquerda.
      { size: [10, 1], position: [-6.4, 4.2, -6.4], color: '#ffffff', intensity: 2.2 },
      { size: [0.8, 10], position: [-4.6, 0.5, -8.7], color: '#ffffff', intensity: 1.6 },
      // Face direita quando começa a abrir, na saída do prisma: reflete atrás dele e para cima.
      { size: [8, 1], position: [1.5, 6, -6.5], color: '#ffffff', intensity: 2 },
      // Face direita no arco até os raios e de volta: reflete para cima, à direita.
      { size: [1, 7], position: [4.3, 6, 5.1], color: '#ffffff', intensity: 2 },
      { size: [1, 7], position: [5.3, 5.8, -4.4], color: '#ffffff', intensity: 1.8 },
      // Face de trás, vista nos raios e na porta: reflete à esquerda.
      { size: [1, 10], position: [-9.4, -0.5, -3.4], color: '#ffffff', intensity: 1.6 },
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

  /** Relevo do fundo (ver terrain-shaders.ts), na mesma grade do prisma e atrás de tudo. */
  private buildTerrain() {
    this.terrainField = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: TERRAIN_FIELD_FRAGMENT,
      uniforms: {
        uCell: { value: 8 },
        uResolution: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        uEye: { value: new Vector3() },
        uViewProjection: { value: new Matrix4() },
        uClipToWorld: { value: new Matrix4() },
        uLoopUnit: { value: 1 },
      },
      blending: NoBlending,
      depthWrite: false,
      depthTest: false,
    }))
    const field = new Mesh(this.track(new PlaneGeometry(2, 2)), this.terrainField)
    field.frustumCulled = false
    this.terrainScene.add(field)
    const { uFrom, uTo, uWorldSpan, uIntensity } = this.beamGlyphs.uniforms
    const material = this.track(new ShaderMaterial({
      vertexShader: BACKDROP_VERTEX,
      fragmentShader: TERRAIN_GLYPH_FRAGMENT,
      uniforms: {
        uTerrain: { value: this.terrainTarget.texture },
        uGrid: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uResolution: { value: new Vector2(1, 1) },
        uPresence: { value: 0 },
        uPrism: { value: this.prismTarget.texture },
        uSpectrum: { value: this.spectrumTarget.texture },
        uState: { value: this.scatterTargets?.[0].texture ?? null },
        uBurstState: this.asciiParticles.uniforms.uBurstState!,
        uOutline: this.asciiParticles.uniforms.uOutline!,
        uScatterAmount: { value: 0 },
        uFrom: uFrom!,
        uTo: uTo!,
        uWorldSpan: uWorldSpan!,
        uBeamLight: uIntensity!,
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }))
    this.shareChartWindows(material)
    // Grade, célula e sopro chegam junto com os das outras camadas.
    this.glyphMaterials.push(material)
    this.terrainGlyphs = new Mesh(this.track(new PlaneGeometry(2, 2)), material)
    this.terrainGlyphs.frustumCulled = false
    this.terrainGlyphs.renderOrder = TERRAIN_RENDER_ORDER
    this.scene.add(this.terrainGlyphs)
  }

  /** Calcula o relevo visto da câmera atual, um pixel por célula. Apagado, não custa nada. */
  private renderTerrain(presence: number, time: number, cell: number) {
    this.terrainGlyphs.visible = presence > 0.001
    if (!this.terrainGlyphs.visible) return
    const field = this.terrainField.uniforms
    const { columns, rows } = this.scatterGrid
    if (this.terrainTarget.width !== columns || this.terrainTarget.height !== rows) this.terrainTarget.setSize(columns, rows)
    field.uCell!.value = cell
    field.uResolution!.value.copy(this.drawingSize)
    this.terrainGlyphs.material.uniforms.uPresence!.value = presence
    field.uTime!.value = time
    field.uEye!.value.copy(this.camera.position)
    const viewProjection = field.uViewProjection!.value as Matrix4
    viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    ;(field.uClipToWorld!.value as Matrix4).copy(viewProjection).invert()
    this.renderer.setRenderTarget(this.terrainTarget)
    this.renderer.render(this.terrainScene, this.scatterCamera)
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
    const bevel = PRISM_BEVEL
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
    for (const texture of [this.ruleDataTexture, this.ruleCandleTexture, this.testDataTexture, this.testTicksTexture]) {
      texture.magFilter = NearestFilter
      texture.minFilter = NearestFilter
      texture.needsUpdate = true
      this.track(texture)
    }
    this.asciiParticles = this.track(new ShaderMaterial({
      vertexShader: ASCII_PARTICLE_VERTEX,
      fragmentShader: ASCII_PARTICLE_FRAGMENT,
      uniforms: {
        uPrism: { value: this.prismTarget.texture },
        uState: { value: null },
        uBurstState: { value: null },
        uLabelMask: { value: this.labelMaskTarget.texture },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
        uHighlight: { value: 0 },
        uRuleRect: { value: new Vector4() },
        uRuleReveal: { value: new Vector4(1, 1, 1, 1) },
        uRulePulse: { value: new Vector4(this.ruleAscii.signalU, this.ruleAscii.signalPriceNorm, 0, 0) },
        uRuleMetrics: { value: new Vector4(this.ruleAscii.signalEmaNorm, this.ruleAscii.signalRsiNorm, this.ruleAscii.rsiThresholdNorm, 0) },
        uRulePlayback: { value: new Vector4(1, -1, -1, 1) },
        uRuleFlash: { value: new Vector4() },
        uRuleFlashOrigin: { value: new Vector4(0, 0, -1, 0) },
        uRuleSellLabel: { value: new Vector4() },
        uRuleBuyLabel: { value: new Vector4() },
        uAssemble: { value: new Vector3(100, 1, 0) },
        uOutline: { value: 0 },
        uLightClear: { value: new Vector4(0, 0, 1, 0) },
        uSpectrum: { value: this.spectrumTarget.texture },
        uSpectrumGain: { value: SPECTRUM_GAIN },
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
        uLabelMask: { value: this.labelMaskTarget.texture },
        uTestData: { value: this.testDataTexture },
        uTestRect: { value: new Vector4() },
        uTestReveal: { value: new Vector3(1, 1, 1) },
        uTestMetrics: { value: new Vector4(this.testLens.splitU, this.testLens.historyWidth, 0, 0) },
        uTestLens: { value: new Vector4(0, 0, this.testLens.lastHistoryCloseV, 0) },
        uTestLiveCandle: { value: new Vector4(this.testLens.liveCandleNorm.openV, this.testLens.liveCandleNorm.closeV, this.testLens.liveCandleNorm.lowV, this.testLens.liveCandleNorm.highV) },
        uTestLivePulse: { value: new Vector2(0, -1) },
        uTestColorState: { value: new Vector4(1, 1, 1, 0) },
        uTestPointer: { value: new Vector4(0, 0, 1, 0) },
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
    this.shareChartWindows(this.asciiParticles)
    this.shareChartWindows(this.spectrumParticles)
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
        uBurst: { value: new Vector4() },
      },
      blending: NoBlending,
      depthWrite: false,
      depthTest: false,
    }))
    const quad = new Mesh(this.track(new PlaneGeometry(2, 2)), this.scatterSimulation)
    quad.frustumCulled = false
    this.scatterScene.add(quad)
    this.buildCharts()
  }

  /**
   * Gráficos de #prisma e #teste numa grade própria, mais fina. Usam os mesmos objetos de uniform do
   * prisma e do leque: quem escreve é só updateStageEngravings.
   */
  private buildCharts() {
    const sellSignal = this.getRuleSignal('sell')
    const buySignal = this.getRuleSignal('buy')
    const { uRuleRect, uRulePulse, uRuleReveal, uRuleMetrics, uRulePlayback, uRuleSellLabel, uRuleBuyLabel, uLabelMask, uResolution } = this.asciiParticles.uniforms
    this.ruleChart = this.createChart(RULE_CHART_FRAGMENT, {
      uRulePulse, uRuleReveal, uRuleMetrics, uRulePlayback, uRuleSellLabel, uRuleBuyLabel, uLabelMask, uResolution,
      uChartRect: uRuleRect!,
      uRuleData: { value: this.ruleDataTexture },
      uRuleCandles: { value: this.ruleCandleTexture },
      uRuleSignals: { value: new Vector4(sellSignal.u, sellSignal.priceNorm, buySignal.u, buySignal.priceNorm) },
      uRuleSellMetrics: { value: new Vector4(sellSignal.rsiNorm, this.ruleAscii.overboughtNorm, 0, 0) },
    })
    const { uTestRect, uTestData, uTestReveal, uTestMetrics, uTestLens, uTestLiveCandle, uTestLivePulse, uTestColorState, uTime } = this.spectrumParticles.uniforms
    this.testChart = this.createChart(TEST_CHART_FRAGMENT, {
      uTestData, uTestReveal, uTestMetrics, uTestLens, uTestLiveCandle, uTestLivePulse, uTestColorState, uTime, uLabelMask, uResolution,
      uChartRect: uTestRect!,
      uTestTicks: { value: this.testTicksTexture },
      uTestTradeA: { value: new Vector4() },
      uTestTradeB: { value: new Vector4() },
    })
    this.placeTestTrades()
  }

  private createChart(fragmentShader: string, uniforms: Record<string, IUniform | undefined>) {
    const material = this.track(new ShaderMaterial({
      vertexShader: CHART_VERTEX,
      fragmentShader,
      uniforms: { ...uniforms as Record<string, IUniform>, uChartCell: { value: new Vector2(4.5, 1) } },
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      depthTest: false,
    }))
    const chart = new Mesh(this.track(new PlaneGeometry(1, 1)), material)
    chart.frustumCulled = false
    chart.renderOrder = CHART_RENDER_ORDER
    chart.visible = false
    this.scene.add(chart)
    return chart
  }

  /** Compras e vendas do backtest ligadas por um traço (zeros: sem operação). */
  private placeTestTrades() {
    const { uTestTradeA, uTestTradeB } = this.testChart.material.uniforms
    for (const [index, uniform] of [uTestTradeA!, uTestTradeB!].entries()) {
      const trade = this.testLens.trades[index]
      const line = uniform.value as Vector4
      if (trade) line.set(trade.buyU, trade.buyV, trade.sellU, trade.sellV)
      else line.set(0, 0, 0, 0)
    }
  }

  /** Mostra o gráfico da parada, com a célula ajustada para cada vela ocupar colunas inteiras. */
  private showChart(chart: Mesh<PlaneGeometry, ShaderMaterial>, barsWidth: number, barCount: number, pixelRatio: number) {
    chart.visible = true
    ;(chart.material.uniforms.uChartCell!.value as Vector2).set(getChartCell(barsWidth, barCount, CHART_CELL_PX[this.tier] * pixelRatio), pixelRatio)
  }

  /**
   * Liga um material de glifos às janelas dos gráficos e à máscara dos rótulos. São os mesmos objetos
   * de uniform em todas as camadas: quem escreve é só updateStageEngravings.
   */
  private shareChartWindows(material: ShaderMaterial) {
    const { uRuleRect, uRulePulse, uLabelMask } = this.asciiParticles.uniforms
    const { uTestRect, uTestMetrics } = this.spectrumParticles.uniforms
    Object.assign(material.uniforms, { uRuleRect, uRulePulse, uLabelMask, uTestRect, uTestMetrics })
  }

  /** Lado da célula dos glifos, em px do buffer. */
  private getCell() {
    return PRISM_CELL_PX[this.tier] * this.renderer.getPixelRatio()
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
    this.burstTargets = [createTarget(), createTarget()]
    // Alvos novos começam com lixo: todos são zerados (todo glifo em casa, parado).
    this.renderer.setClearColor(0x000000, 0)
    for (const target of [...this.scatterTargets, ...this.burstTargets]) {
      this.renderer.setRenderTarget(target)
      this.renderer.clear()
    }
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0x07080a, 1)
    this.setGlyphState(this.scatterTargets[0].texture)
    this.asciiParticles.uniforms.uBurstState!.value = this.burstTargets[0].texture
  }

  private setGlyphState(texture: Texture | null) {
    for (const material of this.glyphMaterials) material.uniforms.uState!.value = texture
  }

  private disposeScatterTargets() {
    for (const target of [...this.scatterTargets ?? [], ...this.burstTargets ?? []]) target.dispose()
    this.scatterTargets = undefined
    this.burstTargets = undefined
    this.setGlyphState(null)
    this.asciiParticles.uniforms.uBurstState!.value = null
  }

  /**
   * Um passo do sopro e outro da explosão, com o mesmo shader: o sopro do cursor sem a onda de choque
   * (vale para todas as camadas) e a onda de choque sem o cursor (só o prisma lê). Cada passo lê o
   * alvo atual, escreve no outro e troca.
   */
  private stepScatter(deltaSeconds: number, time: number, cell: number, pixelRatio: number) {
    if (!this.scatterTargets || !this.burstTargets) return
    const simulation = this.scatterSimulation.uniforms
    const burst = simulation.uBurst!.value as Vector4
    simulation.uCell!.value = cell
    simulation.uPointer!.value.set(this.pointerClient.x * pixelRatio, this.drawingSize.y - this.pointerClient.y * pixelRatio)
    simulation.uPointerVelocity!.value.set(this.pointerVelocity.x * pixelRatio, -this.pointerVelocity.y * pixelRatio)
    simulation.uRadius!.value = SCATTER_RADIUS_PX * pixelRatio
    simulation.uDelta!.value = Math.min(MAX_SCATTER_STEP, deltaSeconds)
    simulation.uTime!.value = time

    burst.set(0, 0, 0, 0)
    simulation.uStrength!.value = SCATTER_STRENGTH
    this.scatterTargets = this.renderScatterStep(this.scatterTargets)
    this.setGlyphState(this.scatterTargets[0].texture)

    burst.copy(this.ruleBurst)
    simulation.uStrength!.value = 0
    this.burstTargets = this.renderScatterStep(this.burstTargets)
    this.asciiParticles.uniforms.uBurstState!.value = this.burstTargets[0].texture
  }

  private renderScatterStep([read, write]: [WebGLRenderTarget, WebGLRenderTarget]): [WebGLRenderTarget, WebGLRenderTarget] {
    this.scatterSimulation.uniforms.uState!.value = read.texture
    this.renderer.setRenderTarget(write)
    this.renderer.render(this.scatterScene, this.scatterCamera)
    this.renderer.setRenderTarget(null)
    return [write, read]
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
    this.shareChartWindows(this.beamGlyphs)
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
    const exitClear = this.asciiParticles.uniforms.uLightClear!.value as Vector4
    exitClear.w = 0
    if (exitDepth >= MIN_BEAM_DEPTH) {
      toBuffer(this.exitHitWorld, this.exitScreenOrigin)
      const pixelsPerUnit = this.drawingSize.y / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2) * exitDepth)
      const cell = this.asciiParticles.uniforms.uCell!.value as number
      const radius = Math.max(IMPACT_RADIUS * EXIT_CLEAR_RADIUS_SCALE * pixelsPerUnit, cell * EXIT_CLEAR_MIN_CELLS)
      exitClear.set(this.exitScreenOrigin.x, this.exitScreenOrigin.y, radius, getExitClearAmount(contact.facing, lightAmount))
    }
    // Sentido do raio central do leque na tela: orienta o núcleo de saída.
    const direction = uniforms.uExitDirection!.value as Vector2
    direction.set(1, 0)
    this.exitRayTipWorld.copy(this.exitHitWorld).add(EXIT_CENTER_RAY_DIRECTION)
    if (exitDepth >= MIN_BEAM_DEPTH && getDepth(this.exitRayTipWorld) >= MIN_BEAM_DEPTH) {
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
   * Etiquetas das moedas integradas ao leque em WebGL: uma malha instanciada de quads rotacionados
   * no ângulo de cada raio, usando um atlas de dois canais em Geist Mono (núcleo + halo óptico) e a
   * mesma simulação de sopro do cursor dos glifos ASCII.
   */
  private buildRayLabels() {
    const baseQuad = new PlaneGeometry(1, 1)
    const geometry = this.track(new InstancedBufferGeometry())
    geometry.index = baseQuad.index
    geometry.setAttribute('position', baseQuad.attributes.position!)
    geometry.setAttribute('uv', baseQuad.attributes.uv!)
    baseQuad.dispose()

    const createDynamicAttribute = (buffer: Float32Array, itemSize: number) => {
      const attribute = new InstancedBufferAttribute(buffer, itemSize)
      attribute.setUsage(DynamicDrawUsage)
      return attribute
    }

    this.labelHomeAttribute = createDynamicAttribute(this.labelHomeData, 2)
    this.labelAxisAttribute = createDynamicAttribute(this.labelAxisData, 2)
    this.labelSizeAttribute = createDynamicAttribute(this.labelSizeData, 2)
    this.labelUvAttribute = createDynamicAttribute(this.labelUvData, 4)
    this.labelInkAttribute = createDynamicAttribute(this.labelInkData, 3)
    this.labelPulseAttribute = createDynamicAttribute(this.labelPulseData, 4)

    geometry.setAttribute('aHome', this.labelHomeAttribute)
    geometry.setAttribute('aAxis', this.labelAxisAttribute)
    geometry.setAttribute('aSize', this.labelSizeAttribute)
    geometry.setAttribute('aUvRect', this.labelUvAttribute)
    geometry.setAttribute('aInk', this.labelInkAttribute)
    geometry.setAttribute('aPulse', this.labelPulseAttribute)
    geometry.instanceCount = 0

    this.labelGeometry = geometry
    this.rebuildLabelAtlas()

    this.labelMaterial = this.track(new ShaderMaterial({
      vertexShader: LABEL_GLYPH_VERTEX,
      fragmentShader: LABEL_GLYPH_FRAGMENT,
      uniforms: {
        uState: { value: null },
        uCandleData: { value: this.candleData },
        uAtlas: { value: this.labelAtlas },
        uGrid: { value: new Vector2(1, 1) },
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
        uScatterAmount: { value: 0 },
        uTime: { value: 0 },
        uRayCount: { value: this.rays.length },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }))
    this.animated.push(this.labelMaterial)
    this.glyphMaterials.push(this.labelMaterial)

    this.labelMesh = new Mesh(this.labelGeometry, this.labelMaterial)
    this.labelMesh.frustumCulled = false
    this.labelMesh.renderOrder = LABEL_RENDER_ORDER
    this.scene.add(this.labelMesh)

    // Máscara fora da tela das até 40 cápsulas (uma leitura O(1) em SPECTRUM_PARTICLE_VERTEX).
    const maskQuad = new PlaneGeometry(1, 1)
    const maskGeometry = this.track(new InstancedBufferGeometry())
    maskGeometry.index = maskQuad.index
    maskGeometry.setAttribute('position', maskQuad.attributes.position!)
    maskQuad.dispose()

    this.labelMaskCenterAttribute = createDynamicAttribute(this.labelMaskCenterData, 2)
    this.labelMaskAxisAttribute = createDynamicAttribute(this.labelMaskAxisData, 2)
    this.labelMaskMetricsAttribute = createDynamicAttribute(this.labelMaskMetricsData, 4)

    maskGeometry.setAttribute('aCenter', this.labelMaskCenterAttribute)
    maskGeometry.setAttribute('aAxis', this.labelMaskAxisAttribute)
    maskGeometry.setAttribute('aMetrics', this.labelMaskMetricsAttribute)
    maskGeometry.instanceCount = 0
    this.labelMaskGeometry = maskGeometry

    this.labelMaskMaterial = this.track(new ShaderMaterial({
      vertexShader: LABEL_MASK_VERTEX,
      fragmentShader: LABEL_MASK_FRAGMENT,
      uniforms: {
        uResolution: { value: new Vector2(1, 1) },
        uCell: { value: 8 },
      },
      transparent: true,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthWrite: false,
      depthTest: false,
    }))
    this.labelMaskMesh = new Mesh(this.labelMaskGeometry, this.labelMaskMaterial)
    this.labelMaskMesh.frustumCulled = false
    this.labelMaskScene.add(this.labelMaskMesh)

    this.watchLabelFonts()
  }

  private getLabelFontFamily() {
    const computed = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim()
    return computed || "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace"
  }

  private rebuildLabelAtlas() {
    const { canvas, advanceRatio } = renderRayLabelAtlasCanvas(this.getLabelFontFamily())
    const texture = new CanvasTexture(canvas)
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.generateMipmaps = true
    texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy())
    texture.needsUpdate = true
    this.labelAtlas?.dispose()
    this.labelAtlas = texture
    this.labelAdvanceRatio = advanceRatio
    if (this.labelMaterial) this.labelMaterial.uniforms.uAtlas!.value = texture
  }

  /** Reconstrói o atlas assim que a Geist Mono terminar de carregar no navegador. */
  private watchLabelFonts() {
    if (!document.fonts) return
    const primaryFamily = this.getLabelFontFamily().split(',')[0]!.replaceAll(/["']/g, '').trim()
    const faces = [...document.fonts].filter(face => face.family.replaceAll(/["']/g, '') === primaryFamily && face.status !== 'loaded')
    if (faces.length === 0) return
    void Promise.allSettled(faces.map(face => face.load())).then(() => {
      if (this.isDisposed) return
      this.rebuildLabelAtlas()
      this.needsRender = true
      this.requestFrame()
    })
  }

  /**
   * Variação de 24 h de cada moeda, na ordem dos raios (`null` = sem cotação ainda). Vira o brilho e
   * a cor de cada raio no leque e escolhe as maiores altas e quedas que entram em destaque completo.
   */
  setRayChanges(changes: readonly (number | null)[]) {
    this.rayChangeValues = [...changes]
    this.rayMarket = getRayMarket(changes, FEATURED_LABELS_PER_SIDE, this.rayMarket)
    if (!this.hasInitializedFeaturedBlend && this.rayMarket.hasData.some(Boolean)) {
      this.hasInitializedFeaturedBlend = true
      this.featuredBlend.fill(0)
      for (const index of this.rayMarket.labeled) this.featuredBlend[index] = 1
    }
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
   * Cada raio projetado na tela é uma reta. Guarda dois pontos dela (px CSS), ambos à frente da
   * câmera, usados para encontrar qual raio está sob o cursor.
   */
  private projectRays(width: number, height: number) {
    // A raiz do leque acompanha a face de saída do prisma girado (placeExitImpact).
    const exit = this.fan.position
    this.camera.updateMatrixWorld()
    const getDepth = (point: Vector3) => -this.cameraSpace.copy(point).applyMatrix4(this.camera.matrixWorldInverse).z
    this.rays.forEach((ray, index) => {
      this.rayDirection.set(...ray.direction)
      const sampleAt = (distance: number) => {
        this.rayPoint.copy(exit).addScaledVector(this.rayDirection, distance)
        if (getDepth(this.rayPoint) <= MIN_BEAM_DEPTH) return null
        this.rayPoint.project(this.camera)
        return {
          x: (this.rayPoint.x * 0.5 + 0.5) * width,
          y: (0.5 - this.rayPoint.y * 0.5) * height,
        }
      }
      let start = Number.NaN
      for (let distance = RAY_SCAN_START; distance < RAY_FAR_DISTANCE; distance *= RAY_SCAN_GROWTH) {
        if (sampleAt(distance)) {
          start = distance * RAY_SCAN_GROWTH
          break
        }
      }
      const offset = index * RAY_LINE_STRIDE
      const first = Number.isFinite(start) ? sampleAt(start) : null
      const farDistance = Math.max(RAY_FAR_DISTANCE, start * 2)
      const second = first ? sampleAt(farDistance) : null
      if (!first || !second) {
        this.rayLines.fill(Number.NaN, offset, offset + RAY_LINE_STRIDE)
        return
      }
      this.rayLines[offset] = first.x
      this.rayLines[offset + 1] = first.y
      this.rayLines[offset + 2] = second.x
      this.rayLines[offset + 3] = second.y
    })
  }

  /** Ângulo do raio `index` na tela (radianos, y para baixo), virado para o texto nunca ficar de cabeça para baixo. */
  private getRayAngle(index: number) {
    const offset = index * RAY_LINE_STRIDE
    const angle = Math.atan2(this.rayLines[offset + 3]! - this.rayLines[offset + 1]!, this.rayLines[offset + 2]! - this.rayLines[offset]!)
    if (angle > Math.PI / 2) return angle - Math.PI
    return angle < -Math.PI / 2 ? angle + Math.PI : angle
  }

  /** Altura do raio `index` na tela na coluna `x` (px CSS), ou NaN se o trecho visível dele não passa por ali. */
  private getRayY(index: number, x: number) {
    const offset = index * RAY_LINE_STRIDE
    const x1 = this.rayLines[offset]!
    const y1 = this.rayLines[offset + 1]!
    const x2 = this.rayLines[offset + 2]!
    const y2 = this.rayLines[offset + 3]!
    if (!Number.isFinite(x1) || Math.abs(x2 - x1) < 1e-3 || (x - x1) * (x - x2) > 0) return Number.NaN
    return y1 + (x - x1) * (y2 - y1) / (x2 - x1)
  }

  /**
   * O mercado no leque: quanto o dado manda no shader, as 40 etiquetas fixas em 3D sobre os raios e
   * o raio sob o cursor, que acende. No celular não há etiquetas nem cursor: o texto fica por cima da cena.
   */
  private placeMarks(deltaSeconds: number) {
    const width = Math.max(1, this.cssSize.x)
    const height = Math.max(1, this.cssSize.y)
    const stop = this.progress * (STOP_COUNT - 1)
    const lightAmount = Math.min(1, Math.max(0, (this.intro - 0.55) / 0.45))
    const visibility = Math.max(0, Math.min(1, (stop - MARKET_FADE_IN_STOP) / MARKET_FADE_STOPS + 1, (MARKET_FADE_OUT_STOP - stop) / MARKET_FADE_STOPS + 1)) * lightAmount
    const hasData = this.rayMarket.hasData.some(Boolean)
    this.fanMaterial.uniforms.uDataAmount!.value = hasData ? visibility : 0
    const marks = this.marks
    marks.opacity = this.narrowQuery.matches || !hasData ? 0 : visibility
    let hovered = -1
    if (marks.opacity > 0) {
      if (this.hasPointer && this.pointerClient.x > width * HOVER_MIN_X) {
        this.projectRays(width, height)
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
    // O cartão ancora no cursor, não no raio: o balanço contínuo do prisma move os raios e,
    // presos a eles, os cartões subiam e desciam devagar mesmo com o mouse parado.
    marks.hover = hovered >= 0 ? { index: hovered, x: this.pointerClient.x, y: this.pointerClient.y, angle: this.getRayAngle(hovered) } : null
    if (hovered !== this.hoveredRay) {
      this.hoveredRay = hovered
      this.writeRayData()
    }
    this.updateRayLabelInstances(marks.opacity, deltaSeconds)
  }

  /**
   * Projeta diretamente as 40 âncoras 3D fixas (fan.position + direction * rayAnchorDistances[i])
   * para o buffer WebGL, sem re-empacotar colunas por quadro: cada moeda se move rigidamente colada
   * ao próprio raio em paralaxe 3D e só alterna peso/variação suavemente no mesmo lugar.
   */
  private updateRayLabelInstances(opacity: number, deltaSeconds: number) {
    if (opacity <= 0.001) {
      if (this.hasInitializedFeaturedBlend) {
        this.featuredBlend.fill(0)
        for (const index of this.rayMarket.labeled) this.featuredBlend[index] = 1
      }
      if (!this.narrowQuery.matches && this.activeStageStrength > 0.001 && (this.activeStageStop === PRISM_STOP || this.activeStageStop === TEST_STOP)) {
        this.updateStageLabelInstances(this.activeStageStop, this.activeStageStrength)
        return
      }
      this.labelMaskGeometry.instanceCount = 0
      this.labelGeometry.instanceCount = 0
      return
    }
    const featuredSet = new Set(this.rayMarket.labeled)
    const blendStep = this.isReduced ? 1 : 1 - Math.exp(-deltaSeconds * FEATURED_BLEND_RATE)
    const pixelRatio = this.renderer.getPixelRatio()
    const cullMargin = LABEL_CULL_MARGIN_PX * pixelRatio
    const exit = this.fan.position
    this.camera.updateMatrixWorld()
    const getDepth = (point: Vector3) => -this.cameraSpace.copy(point).applyMatrix4(this.camera.matrixWorldInverse).z

    let maskCount = 0
    let glyphCount = 0

    for (let index = 0; index < this.rays.length; index++) {
      const coin = PORTFOLIO[index]
      const ray = this.rays[index]
      const worldDistance = this.rayAnchorDistances[index]
      if (!coin || !ray || worldDistance === undefined || maskCount >= MAX_RAY_LABELS) continue

      const targetBlend = featuredSet.has(index) ? 1 : 0
      const nextBlend = this.isReduced ? targetBlend : MathUtils.lerp(this.featuredBlend[index]!, targetBlend, blendStep)
      const blend = Math.abs(nextBlend - targetBlend) < 0.005 ? targetBlend : nextBlend
      this.featuredBlend[index] = blend

      this.rayDirection.set(...ray.direction)
      this.labelAnchorWorld.copy(exit).addScaledVector(this.rayDirection, worldDistance)
      if (getDepth(this.labelAnchorWorld) <= MIN_BEAM_DEPTH) continue

      this.labelAnchorWorld.project(this.camera)
      const centerX = (this.labelAnchorWorld.x * 0.5 + 0.5) * this.drawingSize.x
      const centerY = (this.labelAnchorWorld.y * 0.5 + 0.5) * this.drawingSize.y
      if (centerX < -cullMargin || centerX > this.drawingSize.x + cullMargin || centerY < -cullMargin || centerY > this.drawingSize.y + cullMargin) continue

      // Tangente 3D exata do raio no ponto da âncora (em px do buffer, y para cima), sempre da esquerda para a direita.
      this.labelTipWorld.copy(exit).addScaledVector(this.rayDirection, worldDistance + LABEL_TANGENT_STEP)
      let tangentSign = 1
      if (getDepth(this.labelTipWorld) <= MIN_BEAM_DEPTH) {
        this.labelTipWorld.copy(exit).addScaledVector(this.rayDirection, Math.max(0.5, worldDistance - LABEL_TANGENT_STEP))
        tangentSign = -1
        if (getDepth(this.labelTipWorld) <= MIN_BEAM_DEPTH) continue
      }
      this.labelTipWorld.project(this.camera)
      const tipX = (this.labelTipWorld.x * 0.5 + 0.5) * this.drawingSize.x
      const tipY = (this.labelTipWorld.y * 0.5 + 0.5) * this.drawingSize.y
      let axisX = (tipX - centerX) * tangentSign
      let axisY = (tipY - centerY) * tangentSign
      const axisLength = Math.hypot(axisX, axisY)
      if (axisLength > 1e-4) {
        axisX /= axisLength
        axisY /= axisLength
      }
      else {
        axisX = 1
        axisY = 0
      }
      if (axisX < 0) {
        axisX = -axisX
        axisY = -axisY
      }

      const change = this.rayChangeValues[index] ?? null
      const shouldShowChange = typeof change === 'number' && Number.isFinite(change)
      const tierForText: RayLabelTier = blend >= 0.5 ? 'featured' : 'secondary'
      const fontSize = MathUtils.lerp(RAY_LABEL_SECONDARY_FONT_SIZE_PX, RAY_LABEL_FONT_SIZE_PX, blend)
      const capsuleHeight = MathUtils.lerp(RAY_LABEL_SECONDARY_CAPSULE_HEIGHT_PX, RAY_LABEL_CAPSULE_HEIGHT_PX, blend)
      const horizontalPadding = MathUtils.lerp(RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX, RAY_LABEL_HORIZONTAL_PADDING_PX, blend)
      const advancePx = fontSize * this.labelAdvanceRatio
      const composed = composeRayLabelGlyphs(coin.asset, shouldShowChange ? change : null, advancePx, tierForText)
      if (glyphCount + composed.glyphs.length > MAX_LABEL_GLYPH_INSTANCES) continue

      const isHovered = this.hoveredRay === index
      const secondaryEmphasis = getRayLabelEmphasis(isHovered, 'secondary')
      const featuredEmphasis = getRayLabelEmphasis(isHovered, 'featured')
      const opacityScale = MathUtils.lerp(secondaryEmphasis.opacityScale, featuredEmphasis.opacityScale, blend)
      const highlight = MathUtils.lerp(secondaryEmphasis.highlight, featuredEmphasis.highlight, blend)
      const bridgeScale = MathUtils.lerp(secondaryEmphasis.bridgeScale, featuredEmphasis.bridgeScale, blend)
      const quadSize = fontSize * RAY_LABEL_QUAD_SCALE * pixelRatio

      const activeCapsuleWidth = composed.totalWidthPx + horizontalPadding * 2

      const maskOffset2 = maskCount * 2
      const maskOffset4 = maskCount * 4
      this.labelMaskCenterData[maskOffset2] = centerX
      this.labelMaskCenterData[maskOffset2 + 1] = centerY
      this.labelMaskAxisData[maskOffset2] = axisX
      this.labelMaskAxisData[maskOffset2 + 1] = axisY
      this.labelMaskMetricsData[maskOffset4] = activeCapsuleWidth * 0.5 * pixelRatio
      this.labelMaskMetricsData[maskOffset4 + 1] = capsuleHeight * 0.5 * pixelRatio
      this.labelMaskMetricsData[maskOffset4 + 2] = opacity
      this.labelMaskMetricsData[maskOffset4 + 3] = bridgeScale
      maskCount++

      const composeToneInk = (tone: RayLabelGlyphTone): [number, number, number] => {
        const secondaryInk = getRayLabelInk(tone, ray.color, 'secondary')
        const featuredInk = getRayLabelInk(tone, ray.color, 'featured')
        return [
          MathUtils.lerp(secondaryInk[0], featuredInk[0], blend),
          MathUtils.lerp(secondaryInk[1], featuredInk[1], blend),
          MathUtils.lerp(secondaryInk[2], featuredInk[2], blend),
        ]
      }
      const inkByTone: Record<RayLabelGlyphTone, [number, number, number]> = {
        asset: composeToneInk('asset'),
        up: composeToneInk('up'),
        down: composeToneInk('down'),
      }

      for (const glyph of composed.glyphs) {
        const offsetAlong = glyph.offsetAlong * pixelRatio
        const homeX = centerX + axisX * offsetAlong
        const homeY = centerY + axisY * offsetAlong
        // Revelação suave saindo do prisma ao longo do raio quando a parada do espectro entra.
        const rawReveal = MathUtils.clamp(opacity * 1.45 - glyph.revealOrder * 0.45, 0, 1)
        const glyphOpacity = rawReveal * rawReveal * (3 - 2 * rawReveal) * opacityScale
        const [inkRed, inkGreen, inkBlue] = inkByTone[glyph.tone]

        const offset2 = glyphCount * 2
        const offset3 = glyphCount * 3
        const offset4 = glyphCount * 4

        this.labelHomeData[offset2] = homeX
        this.labelHomeData[offset2 + 1] = homeY
        this.labelAxisData[offset2] = axisX
        this.labelAxisData[offset2 + 1] = axisY
        this.labelSizeData[offset2] = quadSize
        this.labelSizeData[offset2 + 1] = quadSize
        this.labelUvData[offset4] = glyph.entry.u0
        this.labelUvData[offset4 + 1] = glyph.entry.v0
        this.labelUvData[offset4 + 2] = glyph.entry.uWidth
        this.labelUvData[offset4 + 3] = glyph.entry.vHeight
        this.labelInkData[offset3] = inkRed
        this.labelInkData[offset3 + 1] = inkGreen
        this.labelInkData[offset3 + 2] = inkBlue
        this.labelPulseData[offset4] = index
        this.labelPulseData[offset4 + 1] = worldDistance
        this.labelPulseData[offset4 + 2] = glyphOpacity
        this.labelPulseData[offset4 + 3] = highlight

        glyphCount++
      }
    }

    this.labelMaskGeometry.instanceCount = maskCount
    if (maskCount > 0) {
      this.labelMaskCenterAttribute.needsUpdate = true
      this.labelMaskAxisAttribute.needsUpdate = true
      this.labelMaskMetricsAttribute.needsUpdate = true
    }

    this.labelGeometry.instanceCount = glyphCount
    if (glyphCount > 0) {
      this.labelHomeAttribute.needsUpdate = true
      this.labelAxisAttribute.needsUpdate = true
      this.labelSizeAttribute.needsUpdate = true
      this.labelUvAttribute.needsUpdate = true
      this.labelInkAttribute.needsUpdate = true
      this.labelPulseAttribute.needsUpdate = true
    }
  }

  /**
   * Reaproveita os mesmos buffers instanciados (labelMaskMesh + labelMesh) nas paradas #prisma e
   * #teste para desenhar os micro-rótulos ópticos retos (EMA(50), RSI(14), 30, COMPRA, BACKTEST,
   * AGORA, DEMO), com recorte O(1) em uLabelMask e o mesmo sopro do cursor (uState).
   */
  private updateStageLabelInstances(stop: number, stageStrength: number) {
    const rect = stop === PRISM_STOP ? this.ruleStageRect : this.testStageRect
    if (rect.width <= 1 || rect.height <= 1) {
      this.labelMaskGeometry.instanceCount = 0
      this.labelGeometry.instanceCount = 0
      return
    }
    const pixelRatio = this.renderer.getPixelRatio()
    const isCompactTest = (rect.width / Math.max(pixelRatio, 1)) < TEST_COMPACT_WIDTH_PX
    const labels: readonly StageLabelSpec[] = stop === PRISM_STOP
      ? this.ruleAscii.labels
      : composeTestLensLabels({
          isLiveConnected: this.testLens.isLiveConnected,
          isReduced: this.isReduced,
          isCompact: isCompactTest,
          livePrice: this.testLens.livePrice,
          liveCloseTime: this.testLens.liveCloseTime,
          nowMs: Date.now(),
          tickFlashSigned: this.isReduced ? 0 : this.testTickFlashSigned,
          openEase: this.testPlaybackFrame.openEase,
          isLiveUp: this.testLens.liveCandleNorm.isUp,
        })
    const reveal = this.isReduced ? COMPLETE_STAGE_REVEAL : this.stageReveal

    const getRevealAmount = (key: StageLabelSpec['revealKey']) => {
      switch (key) {
        case 'chart': return reveal.ruleChart
        case 'buy': return reveal.ruleSignal * this.getRuleSignalOpacity(this.rulePlaybackFrame.buyAge)
        case 'sell': return reveal.ruleSignal * this.getRuleSignalOpacity(this.rulePlaybackFrame.sellAge)
        case 'history': return reveal.testHistory
        case 'now': return reveal.testNow
        case 'demo': return reveal.testDemo * this.testPlaybackFrame.openEase
      }
    }

    let maskCount = 0
    let glyphCount = 0

    for (const label of labels) {
      const opacity = stageStrength * getRevealAmount(label.revealKey)
      if (opacity <= 0.01 || maskCount >= MAX_RAY_LABELS) continue
      const isSecondary = label.size === 'secondary'
      const fontSize = isSecondary ? STAGE_LABEL_SECONDARY_FONT_SIZE_PX : STAGE_LABEL_FONT_SIZE_PX
      const capsuleHeight = isSecondary ? STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX : STAGE_LABEL_CAPSULE_HEIGHT_PX
      const advancePx = fontSize * this.labelAdvanceRatio
      const quadSize = fontSize * RAY_LABEL_QUAD_SCALE * pixelRatio
      const composed = composeStageLabelGlyphs(label.text, advancePx, label.align)
      if (composed.glyphs.length === 0 || glyphCount + composed.glyphs.length > MAX_LABEL_GLYPH_INSTANCES) continue

      const anchorX = rect.minX + label.u * rect.width
      const anchorY = rect.minY + label.v * rect.height
      const maskCenterX = anchorX + composed.capsuleCenterOffsetPx * pixelRatio
      const maskCenterY = anchorY

      const maskOffset2 = maskCount * 2
      const maskOffset4 = maskCount * 4
      this.labelMaskCenterData[maskOffset2] = maskCenterX
      this.labelMaskCenterData[maskOffset2 + 1] = maskCenterY
      this.labelMaskAxisData[maskOffset2] = 1
      this.labelMaskAxisData[maskOffset2 + 1] = 0
      this.labelMaskMetricsData[maskOffset4] = composed.capsuleWidthPx * 0.5 * pixelRatio
      this.labelMaskMetricsData[maskOffset4 + 1] = capsuleHeight * 0.5 * pixelRatio
      this.labelMaskMetricsData[maskOffset4 + 2] = opacity
      // Sem filamento de raio lateral nos micro-rótulos das paradas.
      this.labelMaskMetricsData[maskOffset4 + 3] = 0
      maskCount++

      const ink = getStageLabelInk(label.tone)
      const highlight = label.tone === 'accent' || label.tone === 'white' ? 0.55 : 0.2

      for (const glyph of composed.glyphs) {
        const homeX = anchorX + glyph.offsetAlong * pixelRatio
        const homeY = anchorY
        const offset2 = glyphCount * 2
        const offset3 = glyphCount * 3
        const offset4 = glyphCount * 4

        this.labelHomeData[offset2] = homeX
        this.labelHomeData[offset2 + 1] = homeY
        this.labelAxisData[offset2] = 1
        this.labelAxisData[offset2 + 1] = 0
        this.labelSizeData[offset2] = quadSize
        this.labelSizeData[offset2 + 1] = quadSize
        this.labelUvData[offset4] = glyph.entry.u0
        this.labelUvData[offset4 + 1] = glyph.entry.v0
        this.labelUvData[offset4 + 2] = glyph.entry.uWidth
        this.labelUvData[offset4 + 3] = glyph.entry.vHeight
        this.labelInkData[offset3] = ink[0]
        this.labelInkData[offset3 + 1] = ink[1]
        this.labelInkData[offset3 + 2] = ink[2]
        // rayIndex = -1 desacopla o pulso dos candles de #espectro em LABEL_GLYPH_VERTEX.
        this.labelPulseData[offset4] = -1
        this.labelPulseData[offset4 + 1] = 0
        this.labelPulseData[offset4 + 2] = opacity
        this.labelPulseData[offset4 + 3] = highlight

        glyphCount++
      }
    }

    this.labelMaskGeometry.instanceCount = maskCount
    if (maskCount > 0) {
      this.labelMaskCenterAttribute.needsUpdate = true
      this.labelMaskAxisAttribute.needsUpdate = true
      this.labelMaskMetricsAttribute.needsUpdate = true
    }

    this.labelGeometry.instanceCount = glyphCount
    if (glyphCount > 0) {
      this.labelHomeAttribute.needsUpdate = true
      this.labelAxisAttribute.needsUpdate = true
      this.labelSizeAttribute.needsUpdate = true
      this.labelUvAttribute.needsUpdate = true
      this.labelInkAttribute.needsUpdate = true
      this.labelPulseAttribute.needsUpdate = true
    }
  }

  attach(host: HTMLElement) {
    this.observer = new ResizeObserver(() => this.resize(host))
    this.observer.observe(host)
    this.resize(host)
    void this.prepare(host).catch(() => { if (!this.isDisposed) this.onFallback() })
    return this
  }

  /**
   * Compila e desenha os primeiros quadros com o canvas ainda fora da página, e só o põe nela pronto.
   * Um canvas WebGL na tela, esperando a placa de vídeo, seguraria também os quadros do loading.
   */
  private async prepare(host: HTMLElement) {
    await this.compileShaders()
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    for (let frame = 0; frame < WARM_MAX_FRAMES && !this.isDisposed; frame++) {
      const startTime = performance.now()
      this.needsRender = true
      this.render(startTime)
      await this.gpuProbe.wait(gl)
      if (performance.now() - startTime < WARM_FRAME_MS) break
    }
    const chrome = this.assemble < 1 && !this.isDisposed ? await this.captureChrome(gl) : undefined
    this.gpuProbe.discard()
    if (this.isDisposed) return
    host.append(this.canvas)
    this.isReady = true
    this.canvas.dataset.ready = ''
    this.onReady(chrome)
    this.needsRender = true
    this.requestFrame()
  }

  /**
   * Brilho do cromo em cada casa da grade ao longo da união, para os símbolos do loading já pousarem
   * com ele. Na abertura a câmera e o prisma ficam parados e o metal só depende do relógio, que
   * durante a união é o dela (ver render). Cada instante é um desenho pequeno, com um pixel por casa.
   */
  private async captureChrome(gl: WebGL2RenderingContext): Promise<LoaderChrome> {
    const pixelRatio = this.renderer.getPixelRatio()
    const layout = composeLoaderLayout({ width: this.cssSize.x, height: this.cssSize.y, pixelRatio, cell: this.getCell() })
    const { width, height, cell } = layout
    const { column, row, columns, rows } = getChromeGrid(layout)
    const camera = this.camera.clone()
    camera.setViewOffset(width, height, column * cell, height - (row + rows) * cell, columns * cell, rows * cell)
    camera.aspect = this.camera.aspect
    camera.updateProjectionMatrix()
    const target = new WebGLRenderTarget(columns, rows * CHROME_FRAME_COUNT)
    target.scissorTest = true
    this.renderer.setClearColor(0x000000, 0)
    for (let frame = 0; frame < CHROME_FRAME_COUNT; frame++) {
      this.liquidTime.value = frame / (CHROME_FRAME_COUNT - 1) * LOADER_JOIN_SECONDS
      target.viewport.set(0, frame * rows, columns, rows)
      target.scissor.copy(target.viewport)
      this.renderer.setRenderTarget(target)
      this.renderer.clear()
      this.renderer.render(this.prismScene, camera)
    }
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0x07080a, 1)
    // Ler antes de a placa terminar prenderia a página.
    await this.gpuProbe.wait(gl)
    const pixels = new Uint8Array(columns * rows * CHROME_FRAME_COUNT * 4)
    if (!this.isDisposed) this.renderer.readRenderTargetPixels(target, 0, 0, columns, rows * CHROME_FRAME_COUNT, pixels)
    target.dispose()
    // O mesmo brilho percebido de ASCII_PARTICLE_VERTEX.
    const levels = Uint8Array.from({ length: pixels.length / 4 }, (_, index) =>
      Math.round(Math.sqrt((0.2126 * pixels[index * 4]! + 0.7152 * pixels[index * 4 + 1]! + 0.0722 * pixels[index * 4 + 2]!) / 255) * 255))
    return { width, height, cell, column, row, columns, rows, levels }
  }

  /**
   * Compila todos os materiais fora do JavaScript, enquanto o loading corre. No primeiro quadro eles
   * compilariam em fila, com a página parada por cerca de um segundo.
   */
  private async compileShaders() {
    // Com a geometria dos glifos ainda vazia, o three compilaria outra variante e repetiria tudo no
    // primeiro quadro.
    this.setScatterGrid(this.getCell())
    // O destino muda o shader (cor de saída e tons), então cada cena compila com o seu.
    const passes: [Scene, Camera, WebGLRenderTarget | null][] = [
      [this.prismScene, this.camera, this.prismTarget],
      [this.spectrumScene, this.camera, this.spectrumTarget],
      [this.labelMaskScene, this.scatterCamera, this.labelMaskTarget],
      [this.terrainScene, this.scatterCamera, this.terrainTarget],
      // Os alvos do sopro têm a mesma cor de saída deste.
      [this.scatterScene, this.scatterCamera, this.spectrumTarget],
      [this.scene, this.camera, null],
    ]
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    const getPrograms = () => (this.renderer.info.programs ?? []).map(({ program }) => program as WebGLProgram)
    for (const [scene, camera, target] of passes) {
      this.renderer.setRenderTarget(target)
      this.renderer.compile(scene, camera)
    }
    this.renderer.setRenderTarget(null)
    if (gl.getExtension('KHR_parallel_shader_compile')) await Promise.all(getPrograms().map(program => waitForProgramLink(gl, program)))
    else await this.gpuProbe.wait(gl)
    if (this.isDisposed || gl.isContextLost()) return
    if (getPrograms().some(program => !gl.getProgramParameter(program, gl.LINK_STATUS))) throw new Error('Shader da cena não compilou')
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
    this.labelMaskTarget.setSize(width, height)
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

  /** O cursor saiu da janela: o prisma volta devagar ao repouso e o destaque de hover apaga. */
  clearPointer() {
    this.hasPointer = false
    this.pointerVelocity.set(0, 0)
    if (this.isReduced && this.marks.opacity > 0) {
      this.needsRender = true
      this.requestFrame()
    }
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

  /**
   * União dos símbolos do loading (0..1): o cromo acende em cada casa depois de o símbolo pousar nela.
   * Até o primeiro pouso a cena espera parada; em 1 o prisma está inteiro.
   */
  setAssemble(assemble: number) {
    if (assemble === this.assemble) return
    this.assemble = assemble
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
    // Aquecida, a cena espera parada até o primeiro símbolo do loading pousar.
    const isWaitingLoader = this.assemble * LOADER_JOIN_SECONDS < LOADER_FIRST_LANDING_SECONDS - 0.05
    if (this.isReady && !isWaitingLoader && !this.frame && this.isVisible && !this.isPaused) this.frame = requestAnimationFrame(this.render)
  }

  private render = (now: number) => {
    this.frame = 0
    // Com "reduzir movimento" nada anda sozinho: a cena só redesenha quando a parada muda.
    const isAnimated = !this.isReduced
    if (!isAnimated && !this.needsRender) return
    // Na união o relógio da cena é o dela, para o cromo ser o que captureChrome entregou ao loading.
    if (this.assemble < 1) this.startTime = now - this.assemble * LOADER_JOIN_SECONDS * 1000
    const time = isAnimated ? (now - this.startTime) / 1000 : 0
    const deltaSeconds = this.lastRenderTime ? Math.max(0, Math.min(0.1, (now - this.lastRenderTime) / 1000)) : 0
    this.lastRenderTime = now
    const pose = mixCameraPose(INTRO_CAMERA_POSE, getCameraPose(this.progress, this.camera.aspect), this.intro)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    // A luz e o véu acendem só no fim da saída da abertura, quando a câmera já está chegando.
    const lightAmount = Math.min(1, Math.max(0, (this.intro - 0.55) / 0.45))
    // Com "reduzir movimento" o prisma não segue o cursor: volta de imediato à pose da parada.
    if (isAnimated) {
      const pointerGoal = this.hasPointer ? this.pointerTarget : POINTER_REST
      this.pointerCurrent.lerp(pointerGoal, 1 - Math.exp(-deltaSeconds * POINTER_FOLLOW_RATE))
    }
    else {
      this.pointerCurrent.copy(POINTER_REST)
    }
    // Na abertura o prisma fica reto: o balanço e o giro para o cursor entram junto com a cena.
    this.prism.rotation.y = (Math.sin(time * 0.35) * 0.06 + this.pointerCurrent.x * POINTER_TILT.y) * this.intro
    this.prism.rotation.x = (Math.sin(time * 0.23) * 0.03 - this.pointerCurrent.y * POINTER_TILT.x) * this.intro
    this.spectrumDepth.rotation.copy(this.prism.rotation)
    for (const material of this.animated) material.uniforms.uTime!.value = time
    this.liquidTime.value = time
    this.renderer.getDrawingBufferSize(this.drawingSize)
    this.veil.uniforms.uIsNarrow!.value = this.narrowQuery.matches ? 1 : 0
    this.veil.uniforms.uAmount!.value = lightAmount
    this.rayFlash = Math.max(0, this.rayFlash - deltaSeconds / RAY_FLASH_DECAY_SECONDS)
    for (const { material, intensity } of this.lights) material.uniforms.uIntensity!.value = intensity * lightAmount
    this.fanMaterial.uniforms.uIntensity!.value *= 1 + RAY_FLASH_GAIN * this.rayFlash * this.rayFlash
    const pixelRatio = this.renderer.getPixelRatio()
    const cell = this.getCell()
    this.setScatterGrid(cell)
    for (const material of this.glyphMaterials) {
      material.uniforms.uResolution!.value.copy(this.drawingSize)
      material.uniforms.uCell!.value = cell
    }
    this.labelMaskMaterial.uniforms.uResolution!.value.copy(this.drawingSize)
    this.labelMaskMaterial.uniforms.uCell!.value = cell
    const focus = this.placeFocus(lightAmount)
    const getFocus = (stop: number) => focus?.stop === stop ? focus.strength : 0
    this.placeBeamGlyphs(lightAmount)
    this.beamGlyphs.uniforms.uIntensity!.value *= 1 + getFocus(LIGHT_STOP) * BEAM_HIGHLIGHT
    this.asciiParticles.uniforms.uHighlight!.value = getFocus(PRISM_STOP)
    // Os símbolos do loading pousam no cromo puro; a bordinha acende enquanto a câmera sai da abertura.
    this.asciiParticles.uniforms.uOutline!.value = this.intro
    const triangleHeight = getIntroTriangleHeight(this.cssSize.x, this.cssSize.y) * pixelRatio
    this.asciiParticles.uniforms.uAssemble!.value.set(
      this.assemble < 1 ? this.assemble * LOADER_JOIN_SECONDS : 100,
      triangleHeight * LOADER_SILHOUETTE_SCALE,
      triangleHeight * LOADER_CENTER_DROP_RATIO,
    )
    this.placeExitImpact(lightAmount)
    this.updateStageEngravings(focus, time, deltaSeconds, pixelRatio)
    // Cursor parado para de soprar logo; com "reduzir movimento" os glifos ficam em casa.
    if (now - this.lastPointerMoveTime > 40) this.pointerVelocity.multiplyScalar(Math.exp(-deltaSeconds * POINTER_VELOCITY_DECAY))
    const isScattering = isAnimated && !!this.scatterTargets
    for (const material of this.glyphMaterials) material.uniforms.uScatterAmount!.value = isScattering ? 1 : 0
    this.placeMarks(deltaSeconds)
    // Primeiro o cromo sozinho, em fundo transparente, na textura que o quad ASCII lê.
    this.renderer.setRenderTarget(this.prismTarget)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.clear()
    this.renderer.render(this.prismScene, this.camera)
    // Depois a luz do leque, também sozinha, na textura dos glifos coloridos.
    this.renderer.setRenderTarget(this.spectrumTarget)
    this.renderer.clear()
    this.renderer.render(this.spectrumScene, this.camera)
    // Máscara O(1) das até 40 cápsulas das etiquetas (limpa transparente fora do espectro ou no celular).
    this.renderer.setRenderTarget(this.labelMaskTarget)
    this.renderer.clear()
    if (this.labelMaskGeometry.instanceCount > 0) this.renderer.render(this.labelMaskScene, this.scatterCamera)
    this.renderTerrain(getTerrainPresence(this.progress) * lightAmount, time, cell)
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(0x07080a, 1)
    if (isScattering) this.stepScatter(deltaSeconds, time, cell, pixelRatio)
    this.renderer.render(this.scene, this.camera)
    this.reportMarks()
    this.needsRender = false
    // A abertura não conta: os quadros atrasados pelos shaders derrubariam a qualidade à toa.
    if (isAnimated && this.assemble === 1 && this.isReady) this.measure(now)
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

  /**
   * Atualiza os uniforms das ilustrações gravadas em ASCII (#prisma no triângulo do metal e #teste
   * na faixa do leque). No celular (uIsNarrow), ficam desligadas para o texto ler sobre a cena.
   */
  private updateStageEngravings(focus: { stop: number; strength: number } | null, time: number, deltaSeconds: number, pixelRatio: number) {
    const ruleUniforms = this.asciiParticles.uniforms
    const spectrumUniforms = this.spectrumParticles.uniforms
    const rulePulse = ruleUniforms.uRulePulse!.value as Vector4
    const ruleReveal = ruleUniforms.uRuleReveal!.value as Vector4
    const ruleRect = ruleUniforms.uRuleRect!.value as Vector4
    const ruleMetrics = ruleUniforms.uRuleMetrics!.value as Vector4
    const testMetrics = spectrumUniforms.uTestMetrics!.value as Vector4
    const testReveal = spectrumUniforms.uTestReveal!.value as Vector3
    const testRect = spectrumUniforms.uTestRect!.value as Vector4
    const testLensUniform = spectrumUniforms.uTestLens!.value as Vector4
    const testLiveCandle = spectrumUniforms.uTestLiveCandle!.value as Vector4
    const testLivePulse = spectrumUniforms.uTestLivePulse!.value as Vector2
    const testColorState = spectrumUniforms.uTestColorState!.value as Vector4
    const testPointer = spectrumUniforms.uTestPointer!.value as Vector4

    this.activeStageStop = -1
    this.activeStageStrength = 0
    this.ruleChart.visible = false
    this.testChart.visible = false
    rulePulse.w = 0
    testMetrics.z = 0
    testMetrics.w = 0
    // Sair da parada zera o replay: ao voltar, a varredura e a abertura da lente recomeçam limpas.
    if (focus?.stop !== PRISM_STOP) this.rulePlaybackStartTime = -1
    if (focus?.stop !== TEST_STOP) {
      this.testPlaybackStartTime = -1
      this.testPlaybackFrame = { ...IDLE_TEST_PLAYBACK }
      const restingPolarity = this.testLens.liveCandleNorm.isUp ? 1 : -1
      this.testLiveBias = restingPolarity
      this.testPointerMood = restingPolarity
      this.testPointerEnergy = 0
      this.testTickFlashSigned = 0
      this.testLastTickSceneTime = -10
    }
    this.ruleBurst.set(0, 0, 0, 0)

    if (!focus || this.narrowQuery.matches || focus.strength <= 0.001) return
    const reveal = this.isReduced ? COMPLETE_STAGE_REVEAL : this.stageReveal
    this.camera.updateMatrixWorld()

    const projectWorldToCss = (x: number, y: number, z: number): ScreenPoint | null => {
      this.stagePoint.set(x, y, z).project(this.camera)
      if (this.stagePoint.z > 1) return null
      return {
        x: (this.stagePoint.x * 0.5 + 0.5) * this.cssSize.x,
        y: (0.5 - this.stagePoint.y * 0.5) * this.cssSize.y,
      }
    }

    if (focus.stop === PRISM_STOP) {
      // Projeta a face frontal girada do prisma a cada quadro: o prisma gira livre com o cursor
      // enquanto o gráfico ASCII inscrito acompanha a face em paralaxe 3D sem jamais sair da silhueta.
      this.prism.updateMatrixWorld()
      const projectedCorners = PRISM_FACE_CORNERS.map(([x, y]) => {
        this.stagePoint.set(x, y, PRISM_DEPTH / 2).applyMatrix4(this.prism.matrixWorld).project(this.camera)
        if (Math.abs(this.stagePoint.z) > 1) return null
        return {
          x: (this.stagePoint.x * 0.5 + 0.5) * this.cssSize.x,
          y: (0.5 - this.stagePoint.y * 0.5) * this.cssSize.y,
        }
      })
      const [apex, bottomLeft, bottomRight] = projectedCorners
      if (!apex || !bottomLeft || !bottomRight) return
      const rect = composePrismAsciiRect(apex, bottomLeft, bottomRight, this.cssSize.y, pixelRatio)
      if (rect.width <= 1 || rect.height <= 1) return
      this.ruleStageRect = rect
      this.activeStageStop = PRISM_STOP
      this.activeStageStrength = focus.strength
      ruleRect.set(rect.minX, rect.minY, rect.width, rect.height)
      ruleReveal.set(reveal.ruleChart, reveal.ruleRsi, reveal.ruleEma, reveal.ruleSignal)
      rulePulse.set(this.ruleAscii.signalU, this.ruleAscii.signalPriceNorm, 0, focus.strength)
      ruleMetrics.w = this.isReduced ? 0 : time
      this.updateRulePlayback(rect, time, pixelRatio)
      this.showChart(this.ruleChart, rect.width * (RULE_PLOT_MAX_U - RULE_PLOT_MIN_U), RULE_BARS - 1, pixelRatio)
      return
    }

    if (focus.stop === TEST_STOP) {
      const worldAnchor = STOP_ANCHORS[TEST_STOP]
      if (!worldAnchor) return
      const anchor = projectWorldToCss(worldAnchor[0], worldAnchor[1], worldAnchor[2])
      if (!anchor) return
      const rect = composeBeamAsciiRect(anchor, this.cssSize.x, this.cssSize.y, pixelRatio)
      if (rect.width <= 1 || rect.height <= 1) return
      this.testStageRect = rect
      this.activeStageStop = TEST_STOP
      this.activeStageStrength = focus.strength
      const isPlaying = !this.isReduced && this.stageReveal.testPlayback > 0.5
      if (!isPlaying) this.testPlaybackStartTime = -1
      else if (this.testPlaybackStartTime < 0) this.testPlaybackStartTime = time
      const frame = this.isReduced
        ? STILL_TEST_PLAYBACK
        : isPlaying ? getTestLensPlaybackFrame(time - this.testPlaybackStartTime) : IDLE_TEST_PLAYBACK
      this.testPlaybackFrame = { ...frame }
      if (!this.isReduced && deltaSeconds > 0) {
        this.testTickFlashSigned *= Math.exp(-deltaSeconds * 2.6)
        if (Math.abs(this.testTickFlashSigned) < 0.01) this.testTickFlashSigned = 0
      }
      const liveUpSigned = this.testLens.liveCandleNorm.isUp ? 1 : -1
      if (this.isReduced) {
        this.testLiveBias = liveUpSigned
        this.testPointerMood = liveUpSigned
        this.testPointerEnergy = 0
      }
      else {
        const targetBias = getTestLiveColorTarget(this.testLens.liveCandleNorm, this.testTickFlashSigned)
        this.testLiveBias = stepTestLiveBias(this.testLiveBias, targetBias, deltaSeconds)
        const pointerSpeed = this.pointerVelocity.length()
        const targetPointerEnergy = this.hasPointer ? MathUtils.clamp(0.45 + Math.min(pointerSpeed / 900, 0.55), 0, 1) : 0
        if (deltaSeconds > 0) {
          const energyRate = targetPointerEnergy > this.testPointerEnergy ? 10 : 3.2
          this.testPointerEnergy = MathUtils.clamp(
            this.testPointerEnergy + (targetPointerEnergy - this.testPointerEnergy) * (1 - Math.exp(-deltaSeconds * energyRate)),
            0,
            1,
          )
        }
        const targetMood = this.hasPointer
          ? getTestPointerMood(this.pointerVelocity.x, this.pointerVelocity.y, this.testLiveBias)
          : this.testLiveBias
        // Responde rápido ao gesto do cursor e guarda o rastro verde/vermelho por ~1,5 s antes de voltar à tendência.
        const pointerMoodRate = pointerSpeed > 25 ? 18.9 : 1.9
        this.testPointerMood = stepTestLiveBias(this.testPointerMood, targetMood, deltaSeconds, pointerMoodRate)
      }
      const tickWaveAge = !this.isReduced && this.testLastTickSceneTime >= 0 ? Math.max(0, time - this.testLastTickSceneTime) : -1
      const { openV, closeV, lowV, highV } = this.testLens.liveCandleNorm
      testRect.set(rect.minX, rect.minY, rect.width, rect.height)
      testReveal.set(reveal.testHistory, reveal.testNow, reveal.testDemo)
      testMetrics.set(this.testLens.splitU, this.testLens.historyWidth, focus.strength, !this.isReduced && focus.strength > 0.45 ? 1 : 0)
      testLensUniform.set(frame.scanU, frame.openEase, this.testLens.lastHistoryCloseV, frame.isScanning ? 1 : 0)
      testLiveCandle.set(openV, closeV, lowV, highV)
      testLivePulse.set(this.isReduced ? 0 : this.testTickFlashSigned, tickWaveAge)
      testColorState.set(this.testLiveBias, this.isReduced ? liveUpSigned : this.testTickWaveDirection, liveUpSigned, 0)
      testPointer.set(
        this.pointerClient.x * pixelRatio,
        this.drawingSize.y - this.pointerClient.y * pixelRatio,
        this.testPointerMood,
        this.isReduced ? 0 : this.testPointerEnergy,
      )
      this.showChart(this.testChart, rect.width * (TEST_HISTORY_MAX_U - TEST_HISTORY_MIN_U), TEST_HISTORY_BARS, pixelRatio)
    }
  }

  /** Atualiza in-place as duas DataTexture da Lente do Presente (#teste) quando chega dado novo da Binance. */
  setTestMarket(snapshot: TestLiveMarketSnapshot) {
    const next = composeTestLensAsciiData(snapshot)
    ;(this.testDataTexture.image.data as Float32Array).set(next.historyTexels)
    this.testDataTexture.needsUpdate = true
    ;(this.testTicksTexture.image.data as Float32Array).set(next.tickTexels)
    this.testTicksTexture.needsUpdate = true
    if (!snapshot.isLiveConnected) {
      this.testTickFlashSigned = 0
    }
    else if (snapshot.lastTickTime > this.testLastTickTime) {
      let effectiveDirection: -1 | 0 | 1 = snapshot.lastTickDirection
      if (effectiveDirection === 0 && next.livePrice !== null && this.testLens.livePrice !== null) {
        effectiveDirection = next.livePrice > this.testLens.livePrice ? 1 : next.livePrice < this.testLens.livePrice ? -1 : 0
      }
      this.testLastTickTime = snapshot.lastTickTime
      if (effectiveDirection !== 0) {
        this.testTickFlashSigned = effectiveDirection
        // A onda em curso guarda origem, tempo e cor até se apagar; o piscar segue cada negócio.
        const now = (performance.now() - this.startTime) / 1000
        if (shouldStartTestTickWave(this.testLastTickSceneTime, now)) {
          this.testTickWaveDirection = resolveTestTickWaveDirection(effectiveDirection, next.liveCandleNorm.isUp)
          this.testLastTickSceneTime = now
        }
      }
    }
    this.testLens = next
    this.placeTestTrades()
    this.needsRender = true
    this.requestFrame()
  }

  private getRuleSignal(side: 'buy' | 'sell') {
    const signal = this.ruleAscii.signals.find(item => item.side === side)
    if (!signal) throw new Error(`Sinal de ${side === 'buy' ? 'compra' : 'venda'} ausente na série de exemplo.`)
    return signal
  }

  private getRuleSignalOpacity(age: number) {
    if (age < 0) return 0
    return Math.min(1, age / RULE_SIGNAL_RISE_SECONDS) * this.rulePlaybackFrame.fade
  }

  /**
   * Replay em loop do gráfico de #prisma: o cursor varre as barras, cada sinal acende a mira e o
   * rótulo ao ser cruzado e a face frontal do prisma pisca em vermelho (venda) ou verde (compra),
   * com uma onda saindo do ponto do sinal. A compra ainda acende o leque, como o pulso de antes.
   */
  private updateRulePlayback(rect: AsciiStageRect, time: number, pixelRatio: number) {
    const uniforms = this.asciiParticles.uniforms
    const isPlaying = !this.isReduced && this.stageReveal.rulePlayback > 0.5
    if (!isPlaying) this.rulePlaybackStartTime = -1
    else if (this.rulePlaybackStartTime < 0) {
      this.rulePlaybackStartTime = time
      this.lastBuyFlashCycle = -1
    }
    const frame = this.isReduced
      ? STILL_RULE_PLAYBACK
      : isPlaying ? getRulePlaybackFrame(time - this.rulePlaybackStartTime, this.ruleAscii.signals) : IDLE_RULE_PLAYBACK
    this.rulePlaybackFrame = { ...frame }
    this.placeRuleLabelSparks(rect, pixelRatio)
    ;(uniforms.uRulePlayback!.value as Vector4).set(frame.headU, frame.sellAge, frame.buyAge, frame.fade)

    const flash = uniforms.uRuleFlash!.value as Vector4
    const flashOrigin = uniforms.uRuleFlashOrigin!.value as Vector4
    flash.set(0, 0, 0, 0)
    flashOrigin.set(0, 0, -1, 0)
    if (!isPlaying) return

    // O sinal mais recente já cruzado comanda a cor e a origem da onda.
    const sellAge = frame.sellAge
    const buyAge = frame.buyAge
    const isBuyLatest = buyAge >= 0 && (sellAge < 0 || buyAge <= sellAge)
    const latestAge = isBuyLatest ? buyAge : sellAge
    if (latestAge >= 0) {
      const signal = this.getRuleSignal(isBuyLatest ? 'buy' : 'sell')
      const [red, green, blue] = isBuyLatest ? RULE_BUY_FLASH : RULE_SELL_FLASH
      flash.set(red, green, blue, Math.exp(-latestAge / RULE_FLASH_DECAY_SECONDS))
      const priceV = RULE_PRICE_MIN_V + signal.priceNorm * (RULE_PRICE_MAX_V - RULE_PRICE_MIN_V)
      const originX = rect.minX + getRulePlotU(signal.u) * rect.width
      const originY = rect.minY + priceV * rect.height
      // A explosão de grãos e o anel de cor saem juntos do ponto do sinal, com a mesma frente.
      const burst = getRuleBurst(latestAge, pixelRatio)
      const ringRadius = burst.radius > 0 ? burst.radius : latestAge * RULE_FLASH_RING_SPEED_PX * pixelRatio
      flashOrigin.set(originX, originY, ringRadius, Math.exp(-latestAge / RULE_GRAIN_TINT_SECONDS))
      this.ruleBurst.set(originX, originY, burst.radius, burst.strength)
    }
    if (buyAge >= 0 && frame.cycleIndex !== this.lastBuyFlashCycle) {
      this.lastBuyFlashCycle = frame.cycleIndex
      this.flashRays()
    }
  }

  /** Centro e meio tamanho (px do buffer) das cápsulas de VENDA e COMPRA, de onde saem as faíscas. */
  private placeRuleLabelSparks(rect: AsciiStageRect, pixelRatio: number) {
    const advancePx = STAGE_LABEL_FONT_SIZE_PX * this.labelAdvanceRatio
    const uniforms = this.asciiParticles.uniforms
    for (const [revealKey, uniformName] of [['sell', 'uRuleSellLabel'], ['buy', 'uRuleBuyLabel']] as const) {
      const label = this.ruleAscii.labels.find(item => item.revealKey === revealKey)
      const target = uniforms[uniformName]!.value as Vector4
      if (!label) {
        target.set(0, 0, 0, 0)
        continue
      }
      const composed = composeStageLabelGlyphs(label.text, advancePx, label.align)
      target.set(
        rect.minX + label.u * rect.width + composed.capsuleCenterOffsetPx * pixelRatio,
        rect.minY + label.v * rect.height,
        composed.capsuleWidthPx * 0.5 * pixelRatio,
        STAGE_LABEL_CAPSULE_HEIGHT_PX * 0.5 * pixelRatio,
      )
    }
  }

  /** Atualiza os canais de revelação das paradas #prisma e #teste (chamado pelo GSAP sem reatividade). */
  setStageReveal(patch: StageRevealPatch) {
    Object.assign(this.stageReveal, patch)
    this.needsRender = true
    this.requestFrame()
  }

  /** Acende o leque por um instante (o sinal da regra saindo do prisma). Com "reduzir movimento", nada. */
  flashRays() {
    if (this.isReduced) return
    this.rayFlash = 1
    this.requestFrame()
  }

  /** Avisa a página da visibilidade do leque de moedas e do raio sob o cursor; apagado, avisa uma vez só. */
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
    this.isDisposed = true
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.observer?.disconnect()
    this.gpuProbe.discard()
    document.removeEventListener('visibilitychange', this.handleVisibility)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.labelAtlas?.dispose()
    this.labelAtlas = undefined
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
    this.labelMaskScene.traverse(dispose)
    this.labelMaskTarget.dispose()
    this.terrainScene.traverse(dispose)
    this.terrainTarget.dispose()
    this.disposeScatterTargets()
    this.scatterScene.traverse(dispose)
    for (const resource of this.disposables) resource.dispose()
    this.disposables = []
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
