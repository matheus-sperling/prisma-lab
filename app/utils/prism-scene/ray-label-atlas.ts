// Atlas óptico de 2 canais e composição tipográfica das etiquetas das moedas integradas ao leque
// de luz em WebGL. As funções de formatação, medição e mapeamento UV são puras (sem DOM nem three)
// para rodarem nos testes; só renderRayLabelAtlasCanvas toca o canvas 2D no navegador.
import { MAX_RAY_LABELS, type Color } from './model'

export const RAY_LABEL_ATLAS_COLUMNS = 8
export const RAY_LABEL_ATLAS_ROWS = 8
export const RAY_LABEL_ATLAS_CELL_PX = 64
export const RAY_LABEL_ATLAS_FONT_PX = 32
/** Razão entre o lado da célula do atlas e a altura nominal da fonte (deixa margem limpa para o halo). */
export const RAY_LABEL_QUAD_SCALE = RAY_LABEL_ATLAS_CELL_PX / RAY_LABEL_ATLAS_FONT_PX

/** Altura nominal do texto no feixe, em px CSS, e dimensões enxutas da cápsula que abraça o texto na grade ASCII. */
export const RAY_LABEL_FONT_SIZE_PX = 13.5
export const RAY_LABEL_CAPSULE_HEIGHT_PX = 15
export const RAY_LABEL_HORIZONTAL_PADDING_PX = 7

export const MAX_GLYPHS_PER_LABEL = 24
export const MAX_LABEL_GLYPH_INSTANCES = MAX_RAY_LABELS * MAX_GLYPHS_PER_LABEL

export type RayLabelGlyphWeight = 'semibold' | 'medium'
export type RayLabelGlyphTone = 'asset' | 'up' | 'down'

export interface RayLabelGlyphEntry {
  character: string
  weight: RayLabelGlyphWeight
  column: number
  row: number
  u0: number
  v0: number
  uWidth: number
  vHeight: number
}

export interface RayLabelGlyphPlacement {
  entry: RayLabelGlyphEntry
  offsetAlong: number
  tone: RayLabelGlyphTone
  revealOrder: number
}

const SEMIBOLD_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const MEDIUM_CHARACTERS = '0123456789↑↓,%+-·.'

const PERCENT_FORMAT = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'never',
})

const GLYPH_DEFINITIONS: readonly { character: string; weight: RayLabelGlyphWeight }[] = [
  ...[...SEMIBOLD_CHARACTERS].map(character => ({ character, weight: 'semibold' as const })),
  ...[...MEDIUM_CHARACTERS].map(character => ({ character, weight: 'medium' as const })),
]

export const RAY_LABEL_GLYPH_ENTRIES: readonly RayLabelGlyphEntry[] = GLYPH_DEFINITIONS.map((definition, index) => {
  const column = index % RAY_LABEL_ATLAS_COLUMNS
  const row = Math.floor(index / RAY_LABEL_ATLAS_COLUMNS)
  return {
    character: definition.character,
    weight: definition.weight,
    column,
    row,
    u0: column / RAY_LABEL_ATLAS_COLUMNS,
    // CanvasTexture usa flipY = true: a linha 0 (topo da imagem 2D) vai para v = 1 - 1/rows..1.
    v0: 1 - (row + 1) / RAY_LABEL_ATLAS_ROWS,
    uWidth: 1 / RAY_LABEL_ATLAS_COLUMNS,
    vHeight: 1 / RAY_LABEL_ATLAS_ROWS,
  }
})

const GLYPH_MAP = new Map<string, RayLabelGlyphEntry>(
  RAY_LABEL_GLYPH_ENTRIES.map(entry => [`${entry.weight}:${entry.character}`, entry]),
)

export function getRayLabelGlyphEntry(character: string, weight: RayLabelGlyphWeight): RayLabelGlyphEntry | null {
  return GLYPH_MAP.get(`${weight}:${character}`) ?? null
}

/** Formata o símbolo do ativo e a variação de 24 h no padrão pt-BR usado no restante da landing. */
export function composeRayLabelText(asset: string, changePercent: number): { assetText: string; changeText: string; isUp: boolean } {
  const safeChange = Number.isFinite(changePercent) ? changePercent : 0
  const isUp = safeChange >= 0
  return {
    assetText: asset.trim().toUpperCase(),
    changeText: `${isUp ? '↑' : '↓'} ${PERCENT_FORMAT.format(Math.abs(safeChange))}%`,
    isUp,
  }
}

function getCharacterAdvance(character: string, advancePx: number): number {
  if (character === ',' || character === '.') return advancePx * 0.74
  if (character === '↑' || character === '↓') return advancePx * 0.96
  return advancePx * 1.05
}

/**
 * Monta os glifos de uma etiqueta centrados no ponto zero ao longo do raio, com respiro entre o
 * código da moeda e a variação, pontuação ajustada e ordem de entrada da esquerda para a direita.
 */
export function composeRayLabelGlyphs(
  asset: string,
  changePercent: number,
  advancePx: number,
): { glyphs: RayLabelGlyphPlacement[]; totalWidthPx: number; capsuleWidthPx: number } {
  const { assetText, changeText, isUp } = composeRayLabelText(asset, changePercent)
  const changeTone: RayLabelGlyphTone = isUp ? 'up' : 'down'
  const rawGlyphs: { entry: RayLabelGlyphEntry; center: number; tone: RayLabelGlyphTone }[] = []

  let cursor = 0
  for (const character of assetText) {
    if (rawGlyphs.length >= MAX_GLYPHS_PER_LABEL) break
    const entry = getRayLabelGlyphEntry(character, 'semibold')
    if (!entry) continue
    const width = getCharacterAdvance(character, advancePx)
    rawGlyphs.push({ entry, center: cursor + width * 0.5, tone: 'asset' })
    cursor += width
  }

  if (rawGlyphs.length > 0 && changeText.length > 0) {
    cursor += advancePx * 1.15
  }

  for (const character of changeText) {
    if (rawGlyphs.length >= MAX_GLYPHS_PER_LABEL) break
    if (character === ' ') {
      cursor += advancePx * 0.48
      continue
    }
    const entry = getRayLabelGlyphEntry(character, 'medium')
    if (!entry) continue
    const width = getCharacterAdvance(character, advancePx)
    rawGlyphs.push({ entry, center: cursor + width * 0.5, tone: changeTone })
    cursor += width
  }

  const totalWidthPx = cursor
  const halfWidth = totalWidthPx * 0.5
  const denominator = Math.max(1, rawGlyphs.length - 1)
  const glyphs: RayLabelGlyphPlacement[] = rawGlyphs.map((item, index) => ({
    entry: item.entry,
    offsetAlong: item.center - halfWidth,
    tone: item.tone,
    revealOrder: rawGlyphs.length > 1 ? index / denominator : 0,
  }))

  return {
    glyphs,
    totalWidthPx,
    capsuleWidthPx: totalWidthPx + RAY_LABEL_HORIZONTAL_PADDING_PX * 2,
  }
}

/**
 * Cor luminosa de cada caractere dentro do feixe: o código da moeda nasce branco tingido pela cor
 * prismática do próprio raio; a variação acompanha o verde e o vermelho luminosos dos candles.
 */
export function getRayLabelInk(tone: RayLabelGlyphTone, rayColor: Color): Color {
  if (tone === 'up') return [0.54, 0.99, 0.76]
  if (tone === 'down') return [1.0, 0.56, 0.64]
  const tintAmount = 0.28
  return [
    0.97 + (rayColor[0] - 0.97) * tintAmount,
    0.98 + (rayColor[1] - 0.98) * tintAmount,
    1.0 + (rayColor[2] - 1.0) * tintAmount,
  ]
}

/**
 * Rasteriza o atlas 512×512 em dois canais (R = caractere nítido em Geist Mono; G = halo óptico
 * suave ao redor dos traços) e devolve também a proporção real de avanço horizontal da fonte.
 */
export function renderRayLabelAtlasCanvas(fontFamily: string): { canvas: HTMLCanvasElement; advanceRatio: number } {
  const width = RAY_LABEL_ATLAS_COLUMNS * RAY_LABEL_ATLAS_CELL_PX
  const height = RAY_LABEL_ATLAS_ROWS * RAY_LABEL_ATLAS_CELL_PX

  const coreCanvas = document.createElement('canvas')
  coreCanvas.width = width
  coreCanvas.height = height
  const coreContext = coreCanvas.getContext('2d', { willReadFrequently: true })!

  const haloCanvas = document.createElement('canvas')
  haloCanvas.width = width
  haloCanvas.height = height
  const haloContext = haloCanvas.getContext('2d', { willReadFrequently: true })!

  const fontByWeight: Record<RayLabelGlyphWeight, string> = {
    semibold: `600 ${RAY_LABEL_ATLAS_FONT_PX}px ${fontFamily}`,
    medium: `500 ${RAY_LABEL_ATLAS_FONT_PX}px ${fontFamily}`,
  }

  // Mede o avanço real da Geist Mono e o centro óptico vertical das maiúsculas para alinhar no eixo do raio.
  coreContext.font = fontByWeight.semibold
  const measuredAdvance = coreContext.measureText('M').width
  const advanceRatio = measuredAdvance > 0 ? measuredAdvance / RAY_LABEL_ATLAS_FONT_PX : 0.62
  const capMetrics = coreContext.measureText('H')
  const baselineOffset = ((capMetrics.actualBoundingBoxAscent || RAY_LABEL_ATLAS_FONT_PX * 0.72) - (capMetrics.actualBoundingBoxDescent || 0)) * 0.5

  for (const context of [coreContext, haloContext]) {
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillStyle = '#ffffff'
  }
  haloContext.shadowColor = '#ffffff'
  haloContext.shadowBlur = 7

  for (const entry of RAY_LABEL_GLYPH_ENTRIES) {
    const centerX = (entry.column + 0.5) * RAY_LABEL_ATLAS_CELL_PX
    const centerY = (entry.row + 0.5) * RAY_LABEL_ATLAS_CELL_PX + baselineOffset
    const font = fontByWeight[entry.weight]

    coreContext.font = font
    coreContext.fillText(entry.character, centerX, centerY)

    haloContext.font = font
    // Duas passadas suaves deixam o halo perceptível ao redor dos traços finos sem estourar o miolo.
    haloContext.fillText(entry.character, centerX, centerY)
    haloContext.fillText(entry.character, centerX, centerY)
  }

  const corePixels = coreContext.getImageData(0, 0, width, height).data
  const haloPixels = haloContext.getImageData(0, 0, width, height).data

  const outputCanvas = document.createElement('canvas')
  outputCanvas.width = width
  outputCanvas.height = height
  const outputContext = outputCanvas.getContext('2d')!
  const combined = outputContext.createImageData(width, height)
  const target = combined.data

  for (let offset = 0; offset < target.length; offset += 4) {
    target[offset] = corePixels[offset + 3]!
    target[offset + 1] = haloPixels[offset + 3]!
    target[offset + 2] = 0
    target[offset + 3] = 255
  }
  outputContext.putImageData(combined, 0, 0)

  return { canvas: outputCanvas, advanceRatio }
}
