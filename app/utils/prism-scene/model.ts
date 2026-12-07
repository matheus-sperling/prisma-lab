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

/** Uma volta da onda de sinais pelo leque, de cima para baixo, em segundos. */
export const SIGNAL_SWEEP_SECONDS = 4
/** Quanto da volta a moeda fica acesa depois que a onda passa (0..1 da volta). */
const SIGNAL_PULSE_SPAN = 0.4

/** Sinal de exemplo de uma moeda na onda. É ilustração, como a regra de exemplo, não resultado. */
export type CoinSignal = 'buy' | 'sell' | 'hold'
const COIN_SIGNALS: readonly CoinSignal[] = ['buy', 'sell', 'hold']

/** Volta atual da onda e onde ela está no leque (0 = raio de cima, 1 = raio de baixo). */
export function getSignalSweep(time: number): { cycle: number; position: number } {
  const turns = Math.max(0, time) / SIGNAL_SWEEP_SECONDS
  const cycle = Math.floor(turns)
  return { cycle, position: turns - cycle }
}

/** Brilho da moeda no raio `rayPosition` (0..1) com a onda em `sweepPosition`: 1 quando a onda passa, caindo até apagar. */
export function getSignalPulse(rayPosition: number, sweepPosition: number): number {
  const elapsed = sweepPosition - rayPosition
  if (elapsed < 0 || elapsed >= SIGNAL_PULSE_SPAN) return 0
  return (1 - elapsed / SIGNAL_PULSE_SPAN) ** 2
}

/** Hash inteiro simples (0..1), estável entre navegadores. */
function getHash(a: number, b: number): number {
  let value = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)
  value = Math.imul(value ^ (value >>> 15), 0xc2b2ae35)
  return ((value ^ (value >>> 13)) >>> 0) / 0x100000000
}

/** Sinal de exemplo da moeda `index` na volta `cycle`: fixo na volta, sorteado de novo na seguinte. */
export function getCoinSignal(index: number, cycle: number): CoinSignal {
  return COIN_SIGNALS[Math.floor(getHash(index, cycle) * COIN_SIGNALS.length)]!
}

/** Moedas que ganham etiqueta na volta `cycle`: `labelCount` espalhadas pelo leque, numa posição que muda a cada volta. */
export function getLabeledCoins(cycle: number, count: number, labelCount: number): number[] {
  const stride = Math.floor(count / labelCount)
  const offset = (cycle * 3) % stride
  return Array.from({ length: labelCount }, (_, slot) => offset + slot * stride)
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

export interface AtlasCell { u: number; v: number; size: number }

/** Grade quadrada para desenhar os ícones das moedas numa textura só (u, v e lado em 0..1). */
export function getAtlasLayout(count: number) {
  const columns = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / columns)
  const size = 1 / Math.max(columns, rows)
  const cells: AtlasCell[] = Array.from({ length: count }, (_, index) => ({ u: (index % columns) * size, v: Math.floor(index / columns) * size, size }))
  return { columns, rows, cells }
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
/** As fichas sentem o sopro num raio um pouco maior que os glifos (são alvos maiores na tela). */
export const COIN_PUSH_RADIUS_PX = 160
/** Até onde uma ficha empurrada pode ir, em px CSS: sai do caminho sem fugir do raio. */
export const MAX_COIN_OFFSET_PX = 260

/** Ficha empurrada: deslocamento em relação ao lugar dela no raio e velocidade, em px CSS (y para baixo). */
export interface PushState { x: number; y: number; velocityX: number; velocityY: number }

export interface PushInput {
  /** Lugar da ficha na tela, sem o empurrão (px CSS). */
  homeX: number
  homeY: number
  /** Cursor e sua velocidade (px CSS e px CSS por segundo); velocidade zero não empurra. */
  pointerX: number
  pointerY: number
  pointerVelocityX: number
  pointerVelocityY: number
  /** 0..1 por ficha: cada uma pega uma fração diferente do sopro e volta no seu ritmo. */
  seed: number
}

export const createPushState = (): PushState => ({ x: 0, y: 0, velocityX: 0, velocityY: 0 })

/**
 * Um passo do empurrão de uma ficha, a mesma física do sopro dos glifos (SCATTER_SIMULATION_FRAGMENT):
 * o cursor em movimento empurra no sentido dele e um pouco para fora, e uma mola quase crítica traz
 * a ficha de volta. Muda e devolve `state`.
 */
export function stepPush(state: PushState, input: PushInput, deltaSeconds: number): PushState {
  const delta = Math.min(1 / 30, Math.max(0, deltaSeconds))
  if (!delta) return state
  const fromPointerX = input.homeX + state.x - input.pointerX
  const fromPointerY = input.homeY + state.y - input.pointerY
  const reach = Math.hypot(fromPointerX, fromPointerY)
  const linear = 1 - smoothstep(clamp(reach / COIN_PUSH_RADIUS_PX, 0, 1))
  const falloff = linear * linear
  const speed = Math.hypot(input.pointerVelocityX, input.pointerVelocityY)
  const outwardX = reach > 0.001 ? fromPointerX / reach : 0
  const outwardY = reach > 0.001 ? fromPointerY / reach : 0
  const share = 0.55 + 0.9 * input.seed
  state.velocityX += (input.pointerVelocityX * share + outwardX * speed * 0.45) * falloff * SCATTER_STRENGTH * delta
  state.velocityY += (input.pointerVelocityY * share + outwardY * speed * 0.45) * falloff * SCATTER_STRENGTH * delta
  const omega = Math.PI * 2 / SCATTER_RETURN_SECONDS * (0.7 + 0.6 * input.seed)
  state.velocityX += (-omega * omega * state.x - 1.7 * omega * state.velocityX) * delta
  state.velocityY += (-omega * omega * state.y - 1.7 * omega * state.velocityY) * delta
  state.x += state.velocityX * delta
  state.y += state.velocityY * delta
  const offset = Math.hypot(state.x, state.y)
  if (offset > MAX_COIN_OFFSET_PX) {
    state.x *= MAX_COIN_OFFSET_PX / offset
    state.y *= MAX_COIN_OFFSET_PX / offset
  }
  return state
}

/** Ganho do brilho da luz do leque antes de virar glifo: a película é contida e precisa ser esticada. */
export const SPECTRUM_GAIN = 3.2


/** Grade de glifos do prisma: uma partícula por célula, cobrindo o buffer de desenho inteiro. */
export function getScatterGrid(width: number, height: number, cell: number) {
  const safeCell = Math.max(1, cell)
  const columns = Math.max(1, Math.ceil(width / safeCell))
  const rows = Math.max(1, Math.ceil(height / safeCell))
  return { columns, rows, count: columns * rows }
}

/** Cor neutra das fichas antes de o ícone carregar e para ícones sem cor. */
export const NEUTRAL_COIN_COLOR: Color = [0.79, 0.81, 0.85]
/** Brilho mínimo (luminância 0..1) da ficha: as escuras ainda aparecem sobre a névoa. */
const MIN_COIN_LUMINANCE = 0.32

const getLuminance = ([red, green, blue]: Color) => 0.2126 * red + 0.7152 * green + 0.0722 * blue

/**
 * Cor de uma moeda a partir dos pixels RGBA do seu ícone: média dos pixels opacos ponderada pela
 * saturação, sem o quase branco e o quase preto (letras e contornos). Ícone sem cor (cinza) fica
 * com a média opaca; sem nenhum pixel opaco, a cor neutra. Clareia até um brilho mínimo.
 */
export function getCoinColor(pixels: Uint8ClampedArray): Color {
  const saturated = [0, 0, 0]
  let saturatedWeight = 0
  const opaque = [0, 0, 0]
  let opaqueCount = 0
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if (pixels[index + 3]! < 200) continue
    const red = pixels[index]! / 255
    const green = pixels[index + 1]! / 255
    const blue = pixels[index + 2]! / 255
    opaque[0]! += red
    opaque[1]! += green
    opaque[2]! += blue
    opaqueCount++
    const max = Math.max(red, green, blue)
    const min = Math.min(red, green, blue)
    if (max < 0.12 || min > 0.9) continue
    const saturation = max === 0 ? 0 : (max - min) / max
    if (saturation < 0.2) continue
    const weight = saturation * saturation
    saturated[0]! += red * weight
    saturated[1]! += green * weight
    saturated[2]! += blue * weight
    saturatedWeight += weight
  }
  let color: Color
  if (saturatedWeight > 0) color = saturated.map(value => value / saturatedWeight) as Color
  else if (opaqueCount > 0) color = opaque.map(value => value / opaqueCount) as Color
  else return NEUTRAL_COIN_COLOR
  const luminance = getLuminance(color)
  if (luminance >= MIN_COIN_LUMINANCE) return color
  // Mistura com branco o bastante para chegar ao brilho mínimo, mantendo o matiz.
  const amount = (MIN_COIN_LUMINANCE - luminance) / (1 - luminance)
  return color.map(value => value + (1 - value) * amount) as Color
}
