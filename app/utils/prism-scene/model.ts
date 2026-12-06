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
export const BEAM_ENTRY: Vector3 = pointOnFace(BOTTOM_LEFT, APEX, 0.55)
export const BEAM_ANGLE = -0.36
export const BEAM_LENGTH = 18
export const BEAM_START: Vector3 = [BEAM_ENTRY[0] - Math.cos(BEAM_ANGLE) * BEAM_LENGTH, BEAM_ENTRY[1] - Math.sin(BEAM_ANGLE) * BEAM_LENGTH, 0]
export const RAY_EXIT: Vector3 = pointOnFace(BOTTOM_RIGHT, APEX, 0.42)
export const RAY_BASE_ANGLE = -0.32
export const RAY_SPREAD = 0.5
/** Longo o bastante para o espectro sair do quadro em qualquer parada: some na névoa, nunca num corte. */
export const RAY_LENGTH = 110

/**
 * Um quadro-chave por parada, compostos para tela em paisagem (o enquadramento por proporção vem
 * depois, em getCameraPose). A câmera abre de frente, sobe pelo feixe, contorna o prisma bem de
 * perto pela frente (sem entrar no vidro), segue os raios, recua para a autoria e termina olhando
 * só a fumaça, enquanto a tela de login assume.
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
  const weight = mix(FRAMING_WEIGHTS[index]!, FRAMING_WEIGHTS[index + 1]!, amount)
  // Sem proporção, a pose é a dos quadros-chave puros.
  const landscape = aspect === undefined ? 0 : getLandscapeAmount(aspect)
  const framed = aspect === undefined ? 0 : weight
  const shift: Vector3 = [LANDSCAPE_SHIFT_X * landscape * framed, PORTRAIT_SHIFT_Y * (1 - landscape) * framed, 0]
  const add = (a: Vector3): Vector3 => [a[0] + shift[0], a[1] + shift[1], a[2]]
  // Só o alvo se move: a câmera gira um pouco em vez de andar, então o caminho nunca chega mais perto do vidro.
  return { position: mixVector(from.position, to.position), target: add(mixVector(from.target, to.target)), fov: mix(from.fov, to.fov, amount) }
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
export const QUALITY_TIERS: Record<QualityTier, { pixelRatioCap: number; particleCount: number; hasLiquidSurface: boolean }> = {
  high: { pixelRatioCap: 2, particleCount: 2400, hasLiquidSurface: true },
  medium: { pixelRatioCap: 1.5, particleCount: 1200, hasLiquidSurface: true },
  low: { pixelRatioCap: 1, particleCount: 500, hasLiquidSurface: false },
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

export type ParticleTone = 'white' | 'green' | 'red'
export interface BeamParticle { offset: number; spread: number; angle: number; size: number; tone: ParticleTone }

/**
 * Pontos de luz do feixe (os dados de mercado chegando): posição ao longo do feixe (0..1), quanto
 * se afastam do eixo, ângulo em volta dele, tamanho e tom. A maioria é branca; alguns pontos levam
 * o verde e o vermelho dos candles. Sorteados com semente, para serem sempre iguais.
 */
export function getBeamParticles(count: number, seed: number): BeamParticle[] {
  let state = seed >>> 0
  const random = () => {
    // mulberry32: rápido e determinístico, suficiente para enfeite.
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: count }, () => {
    const toneRoll = random()
    const tone: ParticleTone = toneRoll < 0.72 ? 'white' : toneRoll < 0.87 ? 'green' : 'red'
    // Raio com cauda: quase todos rentes ao feixe, poucos soltos em volta.
    const spread = 0.02 + Math.pow(random(), 2.4) * 0.9
    return { offset: random(), spread, angle: random() * Math.PI * 2, size: 0.4 + random() * 0.6, tone }
  })
}
