// Matemática pura da cena da landing (feixe → prisma → espectro): caminho da câmera pela rolagem,
// leque de raios das moedas, cores do prisma, atlas dos ícones e níveis de qualidade. Nada de
// three.js nem DOM aqui, para rodar nos testes e não puxar o three para o pacote comum.

export type Vector3 = [number, number, number]
export type Color = [number, number, number]

export interface CameraPose { position: Vector3; target: Vector3; fov: number }

/** Paradas da rolagem: abertura, luz, prisma, espectro, teste, autoria e porta. */
export const STOP_COUNT = 7

/** Prisma triangular: lado do triângulo (plano xy) e profundidade (eixo z), centrado na origem. */
export const PRISM_SIDE = 3
export const PRISM_DEPTH = 2.4
/** Quanto o chanfro das arestas avança para fora do triângulo e para dentro da profundidade. */
export const PRISM_BEVEL = 0.1
export const PRISM_HEIGHT = PRISM_SIDE * Math.sqrt(3) / 2

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const clampProgress = (progress: number) => Number.isFinite(progress) ? clamp(progress, 0, 1) : 0
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
const smoothstep = (t: number) => t * t * (3 - 2 * t)

/**
 * O feixe branco desce do alto à esquerda e toca a face esquerda do prisma; o espectro sai pela
 * face direita, inclinado para baixo. Assim, na abertura, o feixe passa por cima do texto (que
 * fica embaixo à esquerda) em vez de cortá-lo.
 */
const pointOnFace = (from: [number, number], to: [number, number], amount: number): Vector3 => [mix(from[0], to[0], amount), mix(from[1], to[1], amount), 0]
const BOTTOM_LEFT: [number, number] = [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3]
const BOTTOM_RIGHT: [number, number] = [PRISM_SIDE / 2, -PRISM_HEIGHT / 3]
const APEX: [number, number] = [0, PRISM_HEIGHT * 2 / 3]
/** Cantos da face triangular do prisma (x, y), na ordem ápice, base esquerda, base direita. */
export const PRISM_FACE_CORNERS: readonly [number, number][] = [APEX, BOTTOM_LEFT, BOTTOM_RIGHT]
export const BEAM_ENTRY: Vector3 = pointOnFace(BOTTOM_LEFT, APEX, 0.5)
export const BEAM_ANGLE = -0.36
export const BEAM_LENGTH = 18
export const BEAM_START: Vector3 = [BEAM_ENTRY[0] - Math.cos(BEAM_ANGLE) * BEAM_LENGTH, BEAM_ENTRY[1] - Math.sin(BEAM_ANGLE) * BEAM_LENGTH, 0]
/** Comprimento de cada bloco de pulso e velocidade dele em unidades do mundo (constante na rolagem). */
export const BEAM_PULSE_BLOCK = 0.6
export const BEAM_PULSE_SPEED = 0.75

/**
 * Distância 3D ao longo do feixe para uma fração `progress` (0..1) do segmento já projetado na tela.
 * Como a projeção perspectiva comprime o fundo, interpolar em 1/depth devolve a posição real no mundo
 * sem acelerar nem deslocar os pulsos quando a câmera anda na rolagem.
 */
export function getBeamWorldDistance(progress: number, fromDistance: number, toDistance: number, fromDepth: number, toDepth: number): number {
  const clamped = clamp(progress, 0, 1)
  const numerator = mix(fromDistance / fromDepth, toDistance / toDepth, clamped)
  const denominator = mix(1 / fromDepth, 1 / toDepth, clamped)
  return numerator / Math.max(denominator, 1e-6)
}

export interface EntryFaceContactInput {
  beamStart: Vector3
  faceNormal: Vector3
  faceOffset: number
  cameraPosition: Vector3
}

export interface EntryFaceContact {
  point: Vector3
  direction: Vector3
  distance: number
  facing: number
}

const dotProduct = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * Centro exato da face de entrada girada do prisma (`faceNormal` unitária), direção unitária do
 * feixe da origem até esse centro e quanto a face está virada para a câmera (-1..1). Devolve null
 * se a origem ficar atrás ou sobre o plano da face.
 */
export function getEntryFaceContact(input: EntryFaceContactInput): EntryFaceContact | null {
  const { beamStart, faceNormal, faceOffset, cameraPosition } = input
  const point: Vector3 = [
    faceNormal[0] * faceOffset,
    faceNormal[1] * faceOffset,
    faceNormal[2] * faceOffset,
  ]
  const deltaX = point[0] - beamStart[0]
  const deltaY = point[1] - beamStart[1]
  const deltaZ = point[2] - beamStart[2]
  const distance = Math.hypot(deltaX, deltaY, deltaZ)
  if (distance <= 1e-6) return null
  const direction: Vector3 = [deltaX / distance, deltaY / distance, deltaZ / distance]
  if (dotProduct(direction, faceNormal) >= -1e-6) return null
  const toCameraX = cameraPosition[0] - point[0]
  const toCameraY = cameraPosition[1] - point[1]
  const toCameraZ = cameraPosition[2] - point[2]
  const cameraDistance = Math.hypot(toCameraX, toCameraY, toCameraZ)
  const facing = cameraDistance > 1e-6
    ? (toCameraX * faceNormal[0] + toCameraY * faceNormal[1] + toCameraZ * faceNormal[2]) / cameraDistance
    : 0
  return { point, direction, distance, facing }
}

const getFaceImpactAmount = (facing: number) => smoothstep(clamp((facing - 0.04) / 0.2, 0, 1))

/**
 * Visibilidade da face de entrada a partir do cosseno `facing` (normal girada · direção até a câmera):
 * assim que a face vira para a câmera (> 0) o feixe inteiro à frente dela fica visível até o contato;
 * a zona de impacto entra suave assim que a face abre além da quina rasa (0,04..0,24).
 */
export function getEntryFaceVisibility(facing: number): { beamOverFace: number; impactAmount: number } {
  return {
    beamOverFace: smoothstep(clamp(facing / 0.06, 0, 1)),
    impactAmount: getFaceImpactAmount(facing),
  }
}

export interface ExitFaceContactInput {
  faceNormal: Vector3
  faceAxisV: Vector3
  faceOffset: number
  faceVOffset: number
  cameraPosition: Vector3
}

export interface ExitFaceContact {
  point: Vector3
  facing: number
}

/**
 * Ponto exato de saída do espectro na face direita girada do prisma (`faceNormal` e `faceAxisV`
 * unitários) e quanto essa face está virada para a câmera (-1..1).
 */
export function getExitFaceContact(input: ExitFaceContactInput): ExitFaceContact {
  const { faceNormal, faceAxisV, faceOffset, faceVOffset, cameraPosition } = input
  const point: Vector3 = [
    faceNormal[0] * faceOffset + faceAxisV[0] * faceVOffset,
    faceNormal[1] * faceOffset + faceAxisV[1] * faceVOffset,
    faceNormal[2] * faceOffset + faceAxisV[2] * faceVOffset,
  ]
  const toCameraX = cameraPosition[0] - point[0]
  const toCameraY = cameraPosition[1] - point[1]
  const toCameraZ = cameraPosition[2] - point[2]
  const cameraDistance = Math.hypot(toCameraX, toCameraY, toCameraZ)
  const facing = cameraDistance > 1e-6
    ? (toCameraX * faceNormal[0] + toCameraY * faceNormal[1] + toCameraZ * faceNormal[2]) / cameraDistance
    : 0
  return { point, facing }
}

/** Visibilidade da face de saída usando a mesma curva suave de abertura da face de entrada. */
export function getExitFaceVisibility(facing: number): { impactAmount: number } {
  return { impactAmount: getFaceImpactAmount(facing) }
}

/**
 * Quanto o cromo escurece em volta da saída da luz (0..1), para os reflexos não cobrirem o começo do
 * arco-íris: inteiro com a face aberta ou de perfil, some quando ela vira de costas e esconde a saída,
 * e acompanha a luz da cena, apagada na abertura.
 */
export function getExitClearAmount(facing: number, lightAmount: number): number {
  return smoothstep(clamp((facing + 0.5) / 0.35, 0, 1)) * lightAmount
}
/**
 * Parte de um segmento que fica na frente da câmera, como frações de 0 (começo) a 1 (fim).
 * As profundidades são a distância de cada ponta à frente da câmera (negativa atrás dela), e
 * `minDepth` é o plano onde o corte acontece. Um ponto atrás da câmera projeta espelhado na tela,
 * por isso só o trecho visível pode ser projetado; null quando o segmento inteiro está atrás.
 */
export function getVisibleSpan(startDepth: number, endDepth: number, minDepth: number): { from: number; to: number } | null {
  const isStartVisible = startDepth >= minDepth
  const isEndVisible = endDepth >= minDepth
  if (!isStartVisible && !isEndVisible) return null
  if (isStartVisible && isEndVisible) return { from: 0, to: 1 }
  const cut = (minDepth - startDepth) / (endDepth - startDepth)
  return isStartVisible ? { from: 0, to: cut } : { from: cut, to: 1 }
}

export const RAY_EXIT_RATIO = 0.42
export const RAY_EXIT: Vector3 = pointOnFace(BOTTOM_RIGHT, APEX, RAY_EXIT_RATIO)
/** Deslocamento do ponto de saída a partir do meio da face direita ao longo da aresta inclinada (V). */
export const EXIT_FACE_V_OFFSET = (RAY_EXIT_RATIO - 0.5) * PRISM_SIDE
export const RAY_BASE_ANGLE = -0.32
export const RAY_SPREAD = 0.5
/** Longo o bastante para o espectro sair do quadro em qualquer parada: some na névoa, nunca num corte. */
export const RAY_LENGTH = 110

/**
 * Um quadro-chave por parada, compostos para tela em paisagem (o enquadramento por proporção vem
 * depois, em getCameraPose). A câmera abre de frente, sobe pelo feixe, chega bem perto do prisma
 * pela frente (sem entrar no vidro), contorna-o em arco aberto até os raios, recua para a autoria e
 * termina olhando só a fumaça, enquanto a tela de login assume.
 */
export const CAMERA_KEYFRAMES: readonly CameraPose[] = [
  { position: [3.4, 1.6, 9.4], target: [0.2, 0.3, 0], fov: 40 },
  { position: [-8, 4.6, 4.2], target: [-0.6, 0.5, 0], fov: 46 },
  { position: [0.6, -0.4, 4.8], target: [0.3, 0.3, 0], fov: 48 },
  { position: [4, 0.4, -2.6], target: [12, -3.2, 0.6], fov: 56 },
  { position: [9.5, 1.4, -6], target: [15, -4.6, 1], fov: 50 },
  { position: [4, 1.6, 15], target: [3, -0.4, 0], fov: 44 },
  { position: [2, -0.4, -7], target: [2, -0.6, -20], fov: 52 },
]

/**
 * Ponto de controle (Bézier quadrática) de cada trecho entre paradas; null anda em linha reta.
 * Do prisma ao espectro a reta passava rente à face direita e os glifos do metal enchiam a tela:
 * o arco abre para a direita e mostra o prisma inteiro de lado antes de virar para os raios.
 */
const CAMERA_PATH_CONTROLS: readonly (Vector3 | null)[] = [null, null, [6.5, 0.6, 1.4], null, null, null]

/**
 * Quanto cada parada abre espaço para o texto: 1 desloca a cena por inteiro (para a direita em
 * paisagem, para cima na tela em pé), 0 deixa a composição como está.
 */
const FRAMING_WEIGHTS = [1, 0.5, 0.45, 0.5, 0.5, 1, 0]
const LANDSCAPE_SHIFT_X = -2.4
const PORTRAIT_SHIFT_Y = -2.4

/** 0 na tela em pé, 1 em paisagem, transição entre 0,85 e 1,25. */
function getLandscapeAmount(aspect: number) {
  return smoothstep(clamp((aspect - 0.85) / 0.4, 0, 1))
}

export function getStopFromProgress(progress: number): number {
  return Math.round(clampProgress(progress) * (STOP_COUNT - 1))
}

/**
 * Pose da câmera para a rolagem 0..1; entre duas paradas o movimento acelera e freia (smoothstep).
 * `aspect` (largura/altura) desloca o alvo para a cena sair de trás do texto; sem ele,
 * a pose é a dos quadros-chave.
 */
export function getCameraPose(progress: number, aspect?: number): CameraPose {
  const scaled = clampProgress(progress) * (STOP_COUNT - 1)
  const index = Math.min(STOP_COUNT - 2, Math.floor(scaled))
  const amount = smoothstep(scaled - index)
  const from = CAMERA_KEYFRAMES[index]!
  const to = CAMERA_KEYFRAMES[index + 1]!
  const mixVector = (a: Vector3, b: Vector3): Vector3 => [mix(a[0], b[0], amount), mix(a[1], b[1], amount), mix(a[2], b[2], amount)]
  const control = CAMERA_PATH_CONTROLS[index]
  const position: Vector3 = control
    ? [0, 1, 2].map(axis => (1 - amount) ** 2 * from.position[axis]! + 2 * (1 - amount) * amount * control[axis]! + amount ** 2 * to.position[axis]!) as Vector3
    : mixVector(from.position, to.position)
  const weight = mix(FRAMING_WEIGHTS[index]!, FRAMING_WEIGHTS[index + 1]!, amount)
  // Sem proporção, a pose é a dos quadros-chave puros.
  const landscape = aspect === undefined ? 0 : getLandscapeAmount(aspect)
  const framed = aspect === undefined ? 0 : weight
  const shift: Vector3 = [LANDSCAPE_SHIFT_X * landscape * framed, PORTRAIT_SHIFT_Y * (1 - landscape) * framed, 0]
  const add = (a: Vector3): Vector3 => [a[0] + shift[0], a[1] + shift[1], a[2]]
  // Só o alvo se move: a câmera gira um pouco em vez de andar, então o caminho nunca chega mais perto do vidro.
  return { position, target: add(mixVector(from.target, to.target)), fov: mix(from.fov, to.fov, amount) }
}

/**
 * Abertura: a câmera olha o prisma bem de frente, com o centro da altura do vidro no meio da tela.
 * Os glifos desenham um triângulo reto, sem perspectiva, enquanto a landing ainda não entrou.
 */
export const INTRO_CAMERA_POSE: CameraPose = { position: [0, PRISM_HEIGHT / 6, 10], target: [0, PRISM_HEIGHT / 6, 0], fov: 40 }

/** Quanto o relevo do fundo aparece em cada parada: inteiro na abertura, contido onde há texto para ler. */
const TERRAIN_PRESENCE = [1, 0.45, 0.35, 0.4, 0.35, 0.5, 0]

/** Presença do relevo (0..1) na rolagem 0..1, na mesma transição suave da câmera. */
export function getTerrainPresence(progress: number): number {
  const scaled = clampProgress(progress) * (STOP_COUNT - 1)
  const index = Math.min(STOP_COUNT - 2, Math.floor(scaled))
  return mix(TERRAIN_PRESENCE[index]!, TERRAIN_PRESENCE[index + 1]!, smoothstep(scaled - index))
}

/**
 * Relevo do fundo, em unidades da cena: chão bem abaixo do prisma, ondulação baixa em volta dele (a
 * câmera passa por cima) e montanhas que só sobem a partir de `peakStart` do centro.
 */
export const TERRAIN = { baseY: -5, hillHeight: 2, peakHeight: 12, peakStart: 20, peakEnd: 46 } as const

/** Altura máxima do relevo a `distance` do centro da cena (a mesma conta do shader do relevo). */
export function getTerrainCeiling(distance: number): number {
  const rise = smoothstep(clamp((distance - TERRAIN.peakStart) / (TERRAIN.peakEnd - TERRAIN.peakStart), 0, 1))
  return TERRAIN.baseY + TERRAIN.hillHeight + TERRAIN.peakHeight * rise
}

/** Ponto a `distance` unidades do ponto de saída, sobre o raio do meio do leque. */
const pointOnCenterRay = (distance: number): Vector3 => [RAY_EXIT[0] + Math.cos(RAY_BASE_ANGLE) * distance, RAY_EXIT[1] + Math.sin(RAY_BASE_ANGLE) * distance, 0]

/**
 * Onde a cena acende o foco em cada parada (o véu escurece o resto): no feixe chegando (luz), no
 * centro do prisma, no começo do leque (espectro) e mais adiante nos raios (teste). A abertura, a
 * autoria e a porta não têm foco.
 */
export const STOP_ANCHORS: readonly (Vector3 | null)[] = [
  null,
  [mix(BEAM_START[0], BEAM_ENTRY[0], 0.97), mix(BEAM_START[1], BEAM_ENTRY[1], 0.97), 0],
  [0, 0, 0],
  pointOnCenterRay(6.5),
  pointOnCenterRay(10),
  null,
  null,
]

/**
 * Foco da parada mais perto da rolagem `progress` (0..1) e quanto dele aparece (0..1): cheio na
 * parada e apagado antes do meio caminho da próxima, para nunca destacar a parte errada da cena.
 */
export function getStopAnchor(progress: number): { stop: number; point: Vector3; strength: number } | null {
  const scaled = clampProgress(progress) * (STOP_COUNT - 1)
  const stop = Math.round(scaled)
  const point = STOP_ANCHORS[stop]
  if (!point) return null
  const strength = smoothstep(clamp(1 - Math.abs(scaled - stop) * 2.5, 0, 1))
  return strength > 0 ? { stop, point, strength } : null
}

/** Variação de 24 h (em %) abaixo da qual a escala do leque não desce: num dia parado, nenhum raio acende demais. */
export const MIN_RAY_SCALE_PERCENT = 3
/** Margem mínima (em pontos percentuais) para uma moeda desbancar quem já está no Top 6, evitando pisca-pisca por 0,01%. */
export const RAY_FEATURED_HYSTERESIS_PERCENT = 0.25

/** O mercado lido pelo leque: brilho (0..1) e direção de cada raio, e as moedas que ganham etiqueta. */
export interface RayMarket { strengths: number[]; isUp: boolean[]; hasData: boolean[]; labeled: number[] }

/**
 * Brilho de cada raio pela variação de 24 h da moeda dele (`null` = sem cotação ainda). A maior
 * variação do momento acende por inteiro (escala nunca abaixo de MIN_RAY_SCALE_PERCENT) e a raiz
 * deixa as pequenas ainda visíveis. Etiqueta: as `labelCount` maiores altas e as maiores quedas,
 * com histerese opcional sobre o estado anterior para evitar alternância nervosa por 0,01%.
 */
export function getRayMarket(
  changes: readonly (number | null)[],
  labelCount = 3,
  previous?: Pick<RayMarket, 'labeled' | 'isUp'>,
  hysteresisPercent = RAY_FEATURED_HYSTERESIS_PERCENT,
): RayMarket {
  const valid = changes.map(change => typeof change === 'number' && Number.isFinite(change))
  const scale = Math.max(MIN_RAY_SCALE_PERCENT, ...changes.map((change, index) => valid[index] ? Math.abs(change!) : 0))
  const strengths = changes.map((change, index) => valid[index] ? Math.sqrt(Math.min(1, Math.abs(change!) / scale)) : 0)
  const previousGains = new Set<number>()
  const previousLosses = new Set<number>()
  if (previous) {
    for (const index of previous.labeled) {
      if (previous.isUp[index]) previousGains.add(index)
      else previousLosses.add(index)
    }
  }
  const safeHysteresis = Number.isFinite(hysteresisPercent) && hysteresisPercent > 0 ? hysteresisPercent : 0
  const ranked = changes.map((change, index) => ({ change: valid[index] ? change! : 0, index })).filter(({ index }) => valid[index])
  const getGainScore = (item: { change: number; index: number }) => item.change + (previousGains.has(item.index) ? safeHysteresis : 0)
  const getLossScore = (item: { change: number; index: number }) => Math.abs(item.change) + (previousLosses.has(item.index) ? safeHysteresis : 0)
  const gains = ranked
    .filter(({ change }) => change > 0)
    .sort((first, second) => getGainScore(second) - getGainScore(first) || second.change - first.change || first.index - second.index)
    .slice(0, labelCount)
  const losses = ranked
    .filter(({ change }) => change < 0)
    .sort((first, second) => getLossScore(second) - getLossScore(first) || first.change - second.change || first.index - second.index)
    .slice(0, labelCount)
  return {
    strengths,
    isUp: changes.map((change, index) => !!valid[index] && change! >= 0),
    hasData: valid,
    labeled: [...gains, ...losses].map(({ index }) => index).sort((first, second) => first - second),
  }
}

/** Candles por raio no leque: as últimas 24 horas de cada moeda, uma por bloco. */
export const CANDLE_SLOTS = 24
/** Corpo mínimo (0..1) de um candle com dado: o candle quase parado ainda aparece no raio. */
const MIN_CANDLE_BODY = 0.22

export interface CandleInput { open: number; close: number }

/**
 * Candles de cada raio em texels RGBA, uma linha por raio e CANDLE_SLOTS colunas, a mais nova na
 * coluna 0: r = corpo do candle em relação ao maior corpo da mesma moeda (nunca abaixo de
 * MIN_CANDLE_BODY), g = 255 se fechou acima da abertura, a = 255 se há candle. Raio sem dado fica zerado.
 */
export function composeCandleTexels(series: readonly (readonly CandleInput[] | null)[]): Uint8Array {
  const texels = new Uint8Array(series.length * CANDLE_SLOTS * 4)
  series.forEach((candles, ray) => {
    if (!candles?.length) return
    const recent = candles.slice(-CANDLE_SLOTS).reverse()
    const bodies = recent.map(({ open, close }) => open > 0 ? Math.abs(close - open) / open : 0)
    const maxBody = Math.max(...bodies) || 1
    recent.forEach(({ open, close }, slot) => {
      const offset = (ray * CANDLE_SLOTS + slot) * 4
      texels[offset] = Math.round(Math.max(MIN_CANDLE_BODY, bodies[slot]! / maxBody) * 255)
      texels[offset + 1] = close >= open ? 255 : 0
      texels[offset + 3] = 255
    })
  })
  return texels
}

/** Mistura duas poses (0 = from, 1 = to): leva a câmera da abertura até a pose da rolagem. */
export function mixCameraPose(from: CameraPose, to: CameraPose, amount: number): CameraPose {
  if (amount <= 0) return from
  if (amount >= 1) return to
  const mixVector = (a: Vector3, b: Vector3): Vector3 => [mix(a[0], b[0], amount), mix(a[1], b[1], amount), mix(a[2], b[2], amount)]
  return { position: mixVector(from.position, to.position), target: mixVector(from.target, to.target), fov: mix(from.fov, to.fov, amount) }
}

/** Proporção de tela para a qual os quadros-chave foram compostos (paisagem). */
export const REFERENCE_ASPECT = 16 / 10
export const MAX_FOV = 90

/**
 * Campo de visão vertical que mantém a largura vista na proporção de referência: na tela em pé o
 * campo abre (até MAX_FOV) para o prisma e os raios não saírem pelos lados.
 */
export function getFittedFov(fov: number, aspect: number): number {
  if (aspect >= REFERENCE_ASPECT) return fov
  const halfHeight = Math.tan(fov * Math.PI / 360) * REFERENCE_ASPECT / aspect
  return Math.min(MAX_FOV, Math.atan(halfHeight) * 360 / Math.PI)
}

export interface ScreenCorner { x: number; y: number }

/**
 * Cantos da face da frente do prisma na tela da abertura (intro 0), em px CSS com y para baixo:
 * [ápice, base esquerda, base direita]. Conta pura, sem three.js, para o loading da abertura saber
 * onde o prisma vai acender antes de a cena carregar. A câmera da abertura olha reto para -z.
 */
export function projectIntroFaceCorners(width: number, height: number): [ScreenCorner, ScreenCorner, ScreenCorner] {
  const aspect = width / height
  const halfHeight = Math.tan(getFittedFov(INTRO_CAMERA_POSE.fov, aspect) * Math.PI / 360)
  const [cameraX, cameraY, cameraZ] = INTRO_CAMERA_POSE.position
  const depth = cameraZ - PRISM_DEPTH / 2
  const project = ([x, y]: [number, number]): ScreenCorner => ({
    x: ((x - cameraX) / depth / (halfHeight * aspect) * 0.5 + 0.5) * width,
    y: (0.5 - (y - cameraY) / depth / halfHeight * 0.5) * height,
  })
  return [project(APEX), project(BOTTOM_LEFT), project(BOTTOM_RIGHT)]
}

/** Ponto dentro do vidro: triângulo com o vértice para cima no plano xy, profundidade em z. */
export function isInsidePrism([x, y, z]: Vector3): boolean {
  if (Math.abs(z) > PRISM_DEPTH / 2) return false
  const bottom = -PRISM_HEIGHT / 3
  const top = PRISM_HEIGHT * 2 / 3
  if (y < bottom || y > top) return false
  const halfWidth = (top - y) / PRISM_HEIGHT * PRISM_SIDE / 2
  return Math.abs(x) <= halfWidth
}

/** Cores do prisma da marca (--prism em main.css), sem repetir a primeira no fim. */
export const PRISM_COLORS = ['#b6ec86', '#7fe0bb', '#86d8f0', '#8fa4ff', '#b99cf5', '#f0a0b4', '#f2cf8a'] as const

const toColor = (hex: string): Color => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255) as Color

export function getPrismColor(position: number): Color {
  const scaled = clamp(position, 0, 1) * (PRISM_COLORS.length - 1)
  const index = Math.min(PRISM_COLORS.length - 2, Math.floor(scaled))
  const from = toColor(PRISM_COLORS[index]!)
  const to = toColor(PRISM_COLORS[index + 1]!)
  return [0, 1, 2].map(channel => mix(from[channel]!, to[channel]!, scaled - index)) as Color
}

export interface Ray { angle: number; direction: Vector3; color: Color }

/** Leque de raios saindo do prisma, do mais alto ao mais baixo, abrindo `spread` radianos em volta de `baseAngle`. */
export function getRayLayout(count: number, spread: number, baseAngle = 0): Ray[] {
  return Array.from({ length: count }, (_, index) => {
    const position = count > 1 ? index / (count - 1) : 0.5
    const angle = baseAngle + spread / 2 - position * spread
    return { angle, direction: [Math.cos(angle), Math.sin(angle), 0], color: getPrismColor(position) }
  })
}

export type QualityTier = 'high' | 'medium' | 'low'

/**
 * O prisma é de metal líquido. Alto e médio ondulam a superfície na GPU; o baixo (celular fraco ou
 * queda de desempenho) mostra o mesmo cromo parado, sem o deslocamento por vértice.
 */
export const QUALITY_TIERS: Record<QualityTier, { pixelRatioCap: number; hasLiquidSurface: boolean }> = {
  high: { pixelRatioCap: 2, hasLiquidSurface: true },
  medium: { pixelRatioCap: 1.5, hasLiquidSurface: true },
  low: { pixelRatioCap: 1, hasLiquidSurface: false },
}

/** Quanto a superfície do metal sobe e desce, em unidades da cena: o triângulo segue lido como prisma. */
export const LIQUID_AMPLITUDE = 0.05

export function getInitialTier({ isMobile, cpuCount }: { isMobile: boolean; cpuCount: number }): QualityTier {
  if (isMobile) return cpuCount >= 8 ? 'medium' : 'low'
  return cpuCount > 4 ? 'high' : 'medium'
}

/** Quadros lentos demais (média acima de ~35 fps) descem um nível; nunca sobe de volta. */
export const SLOW_FRAME_MS = 28

export function getNextTier(tier: QualityTier, averageFrameMs: number): QualityTier {
  if (averageFrameMs <= SLOW_FRAME_MS) return tier
  return tier === 'high' ? 'medium' : 'low'
}

/** Lado de cada célula do prisma em ASCII, em px CSS, por nível de qualidade (o baixo usa células maiores). */
export const PRISM_CELL_PX: Record<QualityTier, number> = { high: 7, medium: 8, low: 10 }
/** Script que põe a célula do aparelho em --prism-cell antes da primeira pintura (getInitialTier em JS puro). */
export function composeCellScript(): string {
  const { high, medium, low } = PRISM_CELL_PX
  return `document.documentElement.style.setProperty('--prism-cell',(function(m,c){return m?c>=8?${medium}:${low}:c>4?${high}:${medium}})(matchMedia('(pointer: coarse)').matches,navigator.hardwareConcurrency||4)+'px')`
}
/** Quanto o prisma gira na direção do cursor, em radianos, com o cursor na borda da tela. */
export const POINTER_TILT = { y: 0.5, x: 0.3 }
/** Rapidez com que o prisma alcança o cursor (amortecimento exponencial, por segundo). */
export const POINTER_FOLLOW_RATE = 4
/** Raio do sopro do cursor sobre os glifos do prisma, em px CSS. */
export const SCATTER_RADIUS_PX = 130
/** Quanto da velocidade do cursor passa para os glifos dentro do sopro (por segundo). */
export const SCATTER_STRENGTH = 13
/** Tempo aproximado para um glifo soprado voltar ao seu lugar no prisma. */
export const SCATTER_RETURN_SECONDS = 1.2
/** Velocidade do cursor, em px CSS por segundo, acima da qual o sopro não cresce mais. */
export const MAX_POINTER_SPEED = 4000
/** Ganho do brilho da luz do leque antes de virar glifo: a película é contida e precisa ser esticada. */
export const SPECTRUM_GAIN = 3.2


/** Grade de glifos do prisma: uma partícula por célula, cobrindo o buffer de desenho inteiro. */
export function getScatterGrid(width: number, height: number, cell: number) {
  const safeCell = Math.max(1, cell)
  const columns = Math.max(1, Math.ceil(width / safeCell))
  const rows = Math.max(1, Math.ceil(height / safeCell))
  return { columns, rows, count: columns * rows }
}

/** Número máximo de etiquetas integradas ao feixe (todas as 40 moedas da carteira). */
export const MAX_RAY_LABELS = 40

export type RayLabelTier = 'featured' | 'secondary'

const CANONICAL_VIEWPORT_WIDTH = 1440
const CANONICAL_VIEWPORT_HEIGHT = 900
const ANCHOR_COLUMNS = [0.47, 0.535, 0.6, 0.665, 0.73, 0.795, 0.86, 0.91] as const
const ANCHOR_NEAR_DISTANCE = 3
const ANCHOR_FAR_DISTANCE = 45
const ANCHOR_STOP_INDEX = 3

interface AnchorBox {
  centerX: number
  centerY: number
  angle: number
  halfLength: number
  halfHeight: number
}

function projectCanonicalPoint(point: Vector3, pose: CameraPose, aspect: number) {
  const subtract = (first: Vector3, second: Vector3): Vector3 => [first[0] - second[0], first[1] - second[1], first[2] - second[2]]
  const normalize = (vector: Vector3): Vector3 => {
    const length = Math.hypot(...vector) || 1
    return [vector[0] / length, vector[1] / length, vector[2] / length]
  }
  const cross = (first: Vector3, second: Vector3): Vector3 => [
    first[1] * second[2] - first[2] * second[1],
    first[2] * second[0] - first[0] * second[2],
    first[0] * second[1] - first[1] * second[0],
  ]
  const forward = normalize(subtract(pose.target, pose.position))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const offset = subtract(point, pose.position)
  const depth = dotProduct(offset, forward)
  const halfHeight = Math.tan(getFittedFov(pose.fov, aspect) * Math.PI / 360)
  return {
    x: (dotProduct(offset, right) / depth / (halfHeight * aspect) * 0.5 + 0.5) * CANONICAL_VIEWPORT_WIDTH,
    y: (0.5 - dotProduct(offset, up) / depth / halfHeight * 0.5) * CANONICAL_VIEWPORT_HEIGHT,
    depth,
  }
}

/** Ângulo do segmento na tela (px CSS, y para baixo), virado para o texto ler sempre da esquerda para a direita. */
function getReadableSegmentAngle(x1: number, y1: number, x2: number, y2: number): number {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  if (angle > Math.PI / 2) return angle - Math.PI
  return angle < -Math.PI / 2 ? angle + Math.PI : angle
}

/** Teste de separação (SAT 2D) entre duas cápsulas orientadas com folga mínima `paddingPx`. */
function hasOrientedBoxOverlap(first: AnchorBox, second: AnchorBox, paddingPx: number): boolean {
  const margin = paddingPx * 0.5
  const firstHalfLength = first.halfLength + margin
  const firstHalfHeight = first.halfHeight + margin
  const secondHalfLength = second.halfLength + margin
  const secondHalfHeight = second.halfHeight + margin

  const firstCos = Math.cos(first.angle)
  const firstSin = Math.sin(first.angle)
  const secondCos = Math.cos(second.angle)
  const secondSin = Math.sin(second.angle)

  const deltaX = second.centerX - first.centerX
  const deltaY = second.centerY - first.centerY

  const axes: readonly [number, number][] = [
    [firstCos, firstSin],
    [-firstSin, firstCos],
    [secondCos, secondSin],
    [-secondSin, secondCos],
  ]

  for (const [axisX, axisY] of axes) {
    const centerDistance = Math.abs(deltaX * axisX + deltaY * axisY)
    const firstProjection =
      Math.abs(firstCos * axisX + firstSin * axisY) * firstHalfLength
      + Math.abs(-firstSin * axisX + firstCos * axisY) * firstHalfHeight
    const secondProjection =
      Math.abs(secondCos * axisX + secondSin * axisY) * secondHalfLength
      + Math.abs(-secondSin * axisX + secondCos * axisY) * secondHalfHeight
    if (centerDistance > firstProjection + secondProjection) return false
  }
  return true
}

/**
 * Calcula uma única vez a distância 3D fixa de cada moeda ao longo do seu raio (a partir de RAY_EXIT),
 * usando a câmera canônica da parada do espectro e passo coprimo em 8 faixas para garantir folga entre
 * vizinhas mesmo quando qualquer moeda vira destaque no próprio lugar. Como a âncora é fixa em 3D, os
 * textos acompanham os raios em paralaxe real sem jamais pular de coluna na rolagem, no mouse ou nas cotações.
 */
export function composeFixedRayAnchors(rays: readonly Ray[]): number[] {
  if (rays.length === 0) return []

  const pose = getCameraPose(ANCHOR_STOP_INDEX / (STOP_COUNT - 1), REFERENCE_ASPECT)
  const minLeft = CANONICAL_VIEWPORT_WIDTH * 0.44
  const maxRight = CANONICAL_VIEWPORT_WIDTH - 52
  const edgeMargin = 32
  const placedBoxes: AnchorBox[] = []
  const distances: number[] = []

  const envelopes = [
    { halfLength: 64, halfHeight: 8.5, padding: 6 },
    { halfLength: 32, halfHeight: 6.5, padding: 5 },
  ] as const

  for (let index = 0; index < rays.length; index++) {
    const ray = rays[index]!
    const pointAt = (distance: number): Vector3 => [
      RAY_EXIT[0] + ray.direction[0] * distance,
      RAY_EXIT[1] + ray.direction[1] * distance,
      RAY_EXIT[2] + ray.direction[2] * distance,
    ]
    const near = projectCanonicalPoint(pointAt(ANCHOR_NEAR_DISTANCE), pose, REFERENCE_ASPECT)
    const far = projectCanonicalPoint(pointAt(ANCHOR_FAR_DISTANCE), pose, REFERENCE_ASPECT)
    const spanX = far.x - near.x
    const startColumn = (index * 5) % ANCHOR_COLUMNS.length
    let chosenDistance = 10 + startColumn * 2.1

    if (near.depth > 0.2 && far.depth > 0.2 && Math.abs(spanX) >= 1e-3) {
      const angle = getReadableSegmentAngle(near.x, near.y, far.x, far.y)
      const cosAngle = Math.cos(angle)
      const sinAngle = Math.sin(angle)
      const segmentMinX = Math.min(near.x, far.x)
      const segmentMaxX = Math.max(near.x, far.x)
      let isPlaced = false

      for (const envelope of envelopes) {
        if (isPlaced) break
        const projectedHalfX = Math.abs(cosAngle) * envelope.halfLength + Math.abs(sinAngle) * envelope.halfHeight
        const projectedHalfY = Math.abs(sinAngle) * envelope.halfLength + Math.abs(cosAngle) * envelope.halfHeight
        const minCenterX = minLeft + projectedHalfX
        const maxCenterX = maxRight - projectedHalfX
        if (minCenterX > maxCenterX) continue

        for (let offset = 0; offset < ANCHOR_COLUMNS.length; offset++) {
          const fraction = ANCHOR_COLUMNS[(startColumn + offset) % ANCHOR_COLUMNS.length]!
          const centerX = clamp(CANONICAL_VIEWPORT_WIDTH * fraction, minCenterX, maxCenterX)
          if (centerX < segmentMinX || centerX > segmentMaxX) continue
          const progress = (centerX - near.x) / spanX
          const centerY = near.y + progress * (far.y - near.y)
          if (!Number.isFinite(centerY)) continue
          if (centerY - projectedHalfY < edgeMargin || centerY + projectedHalfY > CANONICAL_VIEWPORT_HEIGHT - edgeMargin) continue

          const box: AnchorBox = {
            centerX,
            centerY,
            angle,
            halfLength: envelope.halfLength,
            halfHeight: envelope.halfHeight,
          }
          if (placedBoxes.some(existing => hasOrientedBoxOverlap(existing, box, envelope.padding))) continue
          placedBoxes.push(box)
          chosenDistance = getBeamWorldDistance(progress, ANCHOR_NEAR_DISTANCE, ANCHOR_FAR_DISTANCE, near.depth, far.depth)
          isPlaced = true
          break
        }
      }
    }

    distances.push(chosenDistance)
  }

  return distances
}

