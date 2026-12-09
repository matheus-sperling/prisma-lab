// Loading da abertura da landing, sempre em ASCII: um círculo de pontos girando (cada ponto é um
// aglomerado de glifos) que, quando a cena 3D fica pronta, escorre e forma o prisma em ASCII no
// lugar exato onde a cena vai acendê-lo. Só contas puras, sem DOM, para rodar no Vitest.

export interface LoaderPoint { x: number; y: number }

/** Glifos da mesma família do prisma da cena: ponto, traços na direção do fluxo e cruzes. */
export type LoaderGlyph = '.' | '+' | 'x' | '-' | '/' | '|' | '\\'

export interface LoaderGlyphCell {
  column: number
  row: number
  glyph: LoaderGlyph
  /** Brilho da tinta (0..1,5, como o vLevel do shader). */
  level: number
  /** Tamanho do ponto `.` (0..1, como o brilho do shader). */
  size: number
}

/** Grade igual à da cena: célula `cell` px CSS, centros em (coluna + 0,5) contados da base da tela. */
export interface LoaderGrid { cell: number; height: number }

export interface SpinnerDot { x: number; y: number; angle: number }

export interface LoaderParticle {
  /** Ponto do spinner de onde a partícula sai. */
  dotIndex: number
  /** Deslocamento dentro do ponto, em fração do raio dele (disco unitário). */
  offsetX: number
  offsetY: number
  targetColumn: number
  targetRow: number
  /** Atraso da partícula dentro da transformação (0..LOADER_MAX_DELAY). */
  delay: number
  /** Tamanho do ponto em repouso, já dentro do prisma. */
  restSize: number
  restLevel: number
}

export interface LoaderLayout {
  grid: LoaderGrid
  center: LoaderPoint
  radius: number
  dotRadius: number
  dots: SpinnerDot[]
  particles: LoaderParticle[]
}

export const LOADER_DOT_COUNT = 12
/** Uma volta por segundo, como um spinner comum. */
export const LOADER_TURNS_PER_SECOND = 1
/** O loading gira pelo menos isto antes de virar prisma, mesmo com a cena pronta antes. */
export const LOADER_MIN_SPIN_MS = 1000
export const LOADER_MORPH_MS = 800
/** Raio do círculo em fração da altura do triângulo da abertura. */
export const LOADER_RADIUS_RATIO = 0.3
/** Raio do maior ponto em fração do raio do círculo. */
export const LOADER_DOT_RATIO = 0.2
export const LOADER_MAX_DELAY = 0.35

const TAU = Math.PI * 2
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

/** Mesma curva do 'power3.inOut' da GSAP. */
export function easeInOutCubic(value: number): number {
  const t = clamp(value, 0, 1)
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/** Ruído determinístico em [0..1) por inteiro: mesmo desenho em todo carregamento. */
function hash(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return value - Math.floor(value)
}

export function getCellCenter(grid: LoaderGrid, column: number, row: number): LoaderPoint {
  return { x: (column + 0.5) * grid.cell, y: grid.height - (row + 0.5) * grid.cell }
}

export function getCellAt(grid: LoaderGrid, point: LoaderPoint): { column: number; row: number } {
  return { column: Math.floor(point.x / grid.cell), row: Math.floor((grid.height - point.y) / grid.cell) }
}

/** Os 12 pontos do círculo, no sentido horário a partir do topo. */
export function composeSpinnerDots(center: LoaderPoint, radius: number): SpinnerDot[] {
  return Array.from({ length: LOADER_DOT_COUNT }, (_, index) => {
    const angle = -Math.PI / 2 + (index / LOADER_DOT_COUNT) * TAU
    return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius, angle }
  })
}

/** Posição da cabeça do spinner (em pontos, contínua) após `elapsedMs`. */
export function getSpinnerHead(elapsedMs: number): number {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
  return (elapsed / 1000) * LOADER_TURNS_PER_SECOND * LOADER_DOT_COUNT
}

/** Peso do ponto (1 na cabeça, caindo até o fim da cauda), como na imagem de referência. */
export function getDotWeight(dotIndex: number, head: number): number {
  const behind = (((head - dotIndex) % LOADER_DOT_COUNT) + LOADER_DOT_COUNT) % LOADER_DOT_COUNT
  return (1 - behind / LOADER_DOT_COUNT) ** 1.6
}

function isInsideTriangle(point: LoaderPoint, [a, b, c]: readonly LoaderPoint[]): boolean {
  const sign = (p: LoaderPoint, q: LoaderPoint, r: LoaderPoint) => (p.x - r.x) * (q.y - r.y) - (q.x - r.x) * (p.y - r.y)
  const first = sign(point, a!, b!)
  const second = sign(point, b!, c!)
  const third = sign(point, c!, a!)
  const hasNegative = first < 0 || second < 0 || third < 0
  const hasPositive = first > 0 || second > 0 || third > 0
  return !(hasNegative && hasPositive)
}

/** Células da grade cujo centro cai dentro do triângulo (coluna e linha da cena). */
export function composeTriangleCells(corners: readonly LoaderPoint[], grid: LoaderGrid): { column: number; row: number }[] {
  const xs = corners.map(corner => corner.x)
  const ys = corners.map(corner => corner.y)
  const topLeft = getCellAt(grid, { x: Math.min(...xs), y: Math.min(...ys) })
  const bottomRight = getCellAt(grid, { x: Math.max(...xs), y: Math.max(...ys) })
  const cells: { column: number; row: number }[] = []
  for (let row = bottomRight.row; row <= topLeft.row; row++) {
    for (let column = topLeft.column; column <= bottomRight.column; column++) {
      if (isInsideTriangle(getCellCenter(grid, column, row), corners)) cells.push({ column, row })
    }
  }
  return cells
}

/** Monta o loader inteiro para uma tela: grade, círculo e uma partícula por célula do prisma. */
export function composeLoaderLayout(corners: readonly LoaderPoint[], grid: LoaderGrid): LoaderLayout {
  const ys = corners.map(corner => corner.y)
  const xs = corners.map(corner => corner.x)
  const triangleHeight = Math.max(...ys) - Math.min(...ys)
  const center = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  const radius = Math.max(grid.cell * 4, triangleHeight * LOADER_RADIUS_RATIO)
  const dotRadius = Math.max(grid.cell * 1.2, radius * LOADER_DOT_RATIO)
  const dots = composeSpinnerDots(center, radius)
  const cells = composeTriangleCells(corners, grid)
  const maxDistance = Math.max(1, ...cells.map(cell => {
    const point = getCellCenter(grid, cell.column, cell.row)
    return Math.hypot(point.x - center.x, point.y - center.y)
  }))
  // Cada célula sai do ponto do círculo mais próximo do seu ângulo: o prisma "abre" o círculo
  // para fora em vez de cruzar partículas pelo meio.
  const particles = cells.map((cell, index): LoaderParticle => {
    const point = getCellCenter(grid, cell.column, cell.row)
    const angle = Math.atan2(point.y - center.y, point.x - center.x)
    const turn = ((angle + Math.PI / 2) / TAU + 1) % 1
    const dotIndex = Math.round(turn * LOADER_DOT_COUNT + (hash(index * 3 + 1) - 0.5) * 2) % LOADER_DOT_COUNT
    const spread = Math.sqrt(hash(index * 3 + 2))
    const spreadAngle = hash(index * 3 + 3) * TAU
    const distance = Math.hypot(point.x - center.x, point.y - center.y) / maxDistance
    return {
      dotIndex: (dotIndex + LOADER_DOT_COUNT) % LOADER_DOT_COUNT,
      offsetX: Math.cos(spreadAngle) * spread,
      offsetY: Math.sin(spreadAngle) * spread,
      targetColumn: cell.column,
      targetRow: cell.row,
      delay: distance * LOADER_MAX_DELAY * 0.7 + hash(index * 7 + 5) * LOADER_MAX_DELAY * 0.3,
      restSize: 0.22 + hash(index * 5 + 4) * 0.22,
      restLevel: 0.6 + hash(index * 11 + 6) * 0.25,
    }
  })
  return { grid, center, radius, dotRadius, dots, particles }
}

/** Glifo de traço na direção do movimento (y para baixo na tela), em passos de 45°. */
export function getStrokeGlyph(deltaX: number, deltaY: number): LoaderGlyph {
  const angle = Math.atan2(-deltaY, deltaX)
  const step = ((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4
  return (['-', '/', '|', '\\'] as const)[step]!
}

function getDotRadius(layout: LoaderLayout, weight: number): number {
  return layout.dotRadius * (0.3 + 0.7 * weight)
}

/** Quadro do círculo girando: cada ponto é um aglomerado de glifos. */
function composeSpinFrame(layout: LoaderLayout, head: number): LoaderGlyphCell[] {
  const { grid } = layout
  const cells = new Map<string, LoaderGlyphCell>()
  layout.dots.forEach((dot, dotIndex) => {
    const weight = getDotWeight(dotIndex, head)
    const dotRadius = getDotRadius(layout, weight)
    const from = getCellAt(grid, { x: dot.x - dotRadius, y: dot.y + dotRadius })
    const to = getCellAt(grid, { x: dot.x + dotRadius, y: dot.y - dotRadius })
    for (let row = from.row; row <= to.row; row++) {
      for (let column = from.column; column <= to.column; column++) {
        const point = getCellCenter(grid, column, row)
        const distance = Math.hypot(point.x - dot.x, point.y - dot.y) / Math.max(1, dotRadius)
        // Um ponto pequeno ainda acende pelo menos a célula do centro.
        if (distance > 1 && !(column === getCellAt(grid, dot).column && row === getCellAt(grid, dot).row)) continue
        const core = 1 - clamp(distance, 0, 1)
        const glyph: LoaderGlyph = weight > 0.6 && core > 0.55 ? (weight > 0.85 ? '+' : 'x') : '.'
        const cell: LoaderGlyphCell = { column, row, glyph, level: 0.35 + 0.95 * weight * (0.55 + 0.45 * core), size: 0.2 + 0.6 * weight * (0.4 + 0.6 * core) }
        const key = `${column}:${row}`
        const existing = cells.get(key)
        if (!existing || existing.level < cell.level) cells.set(key, cell)
      }
    }
  })
  return [...cells.values()]
}

/**
 * Quadro do loader. `morph` 0 = só o círculo girando; de 0 a 1 as partículas saem dos pontos (que
 * seguem girando), correm pela grade como traços na direção do voo e assentam como `.` no prisma.
 * Tudo cai na grade: nunca aparece nada que não seja um caractere numa célula.
 */
export function getLoaderFrame(layout: LoaderLayout, elapsedMs: number, morph: number): LoaderGlyphCell[] {
  const head = getSpinnerHead(elapsedMs)
  const amount = clamp(Number.isFinite(morph) ? morph : 0, 0, 1)
  if (amount <= 0) return composeSpinFrame(layout, head)
  const { grid, center, radius } = layout
  // O círculo segue girando e se fecha um pouco enquanto esvazia.
  const swirl = (elapsedMs / 1000) * 0.6 * amount
  const cells = new Map<string, LoaderGlyphCell>()
  for (const particle of layout.particles) {
    const local = easeInOutCubic((amount - particle.delay) / (1 - LOADER_MAX_DELAY))
    const dot = layout.dots[particle.dotIndex]!
    const weight = getDotWeight(particle.dotIndex, head)
    const dotRadius = getDotRadius(layout, weight)
    const angle = dot.angle + swirl
    const originX = center.x + Math.cos(angle) * radius + particle.offsetX * dotRadius
    const originY = center.y + Math.sin(angle) * radius + particle.offsetY * dotRadius
    const target = getCellCenter(grid, particle.targetColumn, particle.targetRow)
    const x = mix(originX, target.x, local)
    const y = mix(originY, target.y, local)
    const { column, row } = local >= 1 ? { column: particle.targetColumn, row: particle.targetRow } : getCellAt(grid, { x, y })
    const isFlying = local > 0.04 && local < 0.96
    const glyph: LoaderGlyph = isFlying ? getStrokeGlyph(target.x - originX, target.y - originY) : '.'
    const startLevel = 0.35 + 0.95 * weight
    const cell: LoaderGlyphCell = {
      column,
      row,
      glyph,
      level: mix(startLevel, particle.restLevel, local) + (isFlying ? 0.25 : 0),
      size: mix(0.2 + 0.6 * weight, particle.restSize, local),
    }
    const key = `${column}:${row}`
    const existing = cells.get(key)
    if (!existing || existing.level < cell.level) cells.set(key, cell)
  }
  return [...cells.values()]
}
