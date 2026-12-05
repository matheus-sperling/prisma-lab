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

/** O feixe branco vem da esquerda (x negativo) e o espectro sai para a direita. */
export const BEAM_START_X = -16
export const RAY_LENGTH = 22

/**
 * Um quadro-chave por parada. A câmera abre de lado (como o desenho de um prisma), desce até o
 * feixe, entra no vidro, sai pelos raios, recua para a autoria e termina mergulhando na parede de
 * candles do fundo, que dá lugar ao tecido de candles da tela de login.
 */
export const CAMERA_KEYFRAMES: readonly CameraPose[] = [
  { position: [-2.6, -0.9, 9.5], target: [-2.6, -1.5, 0], fov: 42 },
  { position: [-7.5, 0.5, 2.6], target: [0, 0, 0], fov: 46 },
  { position: [0, -0.05, 0.2], target: [6, 0, 0], fov: 70 },
  { position: [3.2, 0.3, -1.8], target: [12, 0, 0.6], fov: 58 },
  { position: [8, 2.2, -5.5], target: [14, -0.4, 1], fov: 50 },
  { position: [4, 1.6, 15], target: [3, 0, 0], fov: 44 },
  { position: [3, -1, -5.5], target: [3, -1, -12], fov: 52 },
]

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const clampProgress = (progress: number) => Number.isFinite(progress) ? clamp(progress, 0, 1) : 0
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
const smoothstep = (t: number) => t * t * (3 - 2 * t)

export function getStopFromProgress(progress: number): number {
  return Math.round(clampProgress(progress) * (STOP_COUNT - 1))
}

/** Pose da câmera para a rolagem 0..1; entre duas paradas o movimento acelera e freia (smoothstep). */
export function getCameraPose(progress: number): CameraPose {
  const scaled = clampProgress(progress) * (STOP_COUNT - 1)
  const index = Math.min(STOP_COUNT - 2, Math.floor(scaled))
  const amount = smoothstep(scaled - index)
  const from = CAMERA_KEYFRAMES[index]!
  const to = CAMERA_KEYFRAMES[index + 1]!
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

/** Leque de raios saindo do prisma para a direita, do mais alto ao mais baixo, abrindo `spread` radianos. */
export function getRayLayout(count: number, spread: number): Ray[] {
  return Array.from({ length: count }, (_, index) => {
    const position = count > 1 ? index / (count - 1) : 0.5
    const angle = spread / 2 - position * spread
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

/** Alto e médio usam vidro com refração de verdade (transmission); o baixo usa um shader barato. */
export const QUALITY_TIERS: Record<QualityTier, { pixelRatioCap: number; particleCount: number; hasTransmission: boolean }> = {
  high: { pixelRatioCap: 2, particleCount: 2400, hasTransmission: true },
  medium: { pixelRatioCap: 1.5, particleCount: 1200, hasTransmission: true },
  low: { pixelRatioCap: 1, particleCount: 500, hasTransmission: false },
}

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

export interface BeamCandle { offset: number; height: number; isRising: boolean }

/** Candles do feixe de mercado: posição ao longo do feixe (0..1), altura e direção, sorteados com semente. */
export function getBeamCandles(count: number, seed: number): BeamCandle[] {
  let state = seed >>> 0
  const random = () => {
    // mulberry32: rápido e determinístico, suficiente para enfeite.
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: count }, () => ({ offset: random(), height: 0.15 + random() * 0.85, isRising: random() > 0.45 }))
}
