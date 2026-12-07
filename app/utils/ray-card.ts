// Lógica pura do cartão flutuante no leque da landing: leitura da cotação 24 h (incluindo máxima
// e mínima quando entregues pela Binance), resolução da faixa e posicionamento preso às bordas.

export interface LiveTicker {
  price: number
  changePercent: number
  high: number | null
  low: number | null
}

export interface RayRange {
  low: number
  high: number
}

export interface RayCardPlacementInput {
  cursorX: number
  cursorY: number
  cardWidth: number
  cardHeight: number
  layerWidth: number
  layerHeight: number
  offsetX?: number
  edgeMargin?: number
  topMargin?: number
}

export interface RayCardPlacement {
  x: number
  y: number
  isFlipped: boolean
}

export interface RayCardDimensions {
  width: number
  height: number
}

export type RayTrendTone = 'up' | 'down' | 'neutral'

const DEFAULT_OFFSET_X = 18
const DEFAULT_EDGE_MARGIN = 16
const DEFAULT_TOP_MARGIN = 76
const DEFAULT_CARD_WIDTH = 244
const DEFAULT_CARD_HEIGHT = 208

function isPositiveFinite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/** Tom visual da variação de 24 h: neutro enquanto não há cotação ao vivo. */
export function getRayTrendTone(ticker: LiveTicker | null | undefined): RayTrendTone {
  if (!ticker) return 'neutral'
  return ticker.changePercent < 0 ? 'down' : 'up'
}

/**
 * Dimensões usadas no posicionamento do cartão: enquanto o conteúdo ainda não montou no quadro
 * zero (o contêiner vazio só mede padding e borda), usa o tamanho padrão do cartão completo.
 */
export function getRayCardDimensions(
  measuredWidth: number,
  measuredHeight: number,
  hasContent: boolean,
): RayCardDimensions {
  return {
    width: hasContent && isPositiveFinite(measuredWidth) ? measuredWidth : DEFAULT_CARD_WIDTH,
    height: hasContent && isPositiveFinite(measuredHeight) ? measuredHeight : DEFAULT_CARD_HEIGHT,
  }
}

/** Valida preço e abertura de 24 h; máxima e mínima ficam nulas se vierem ausentes ou inconsistentes. */
export function composeLiveTicker(price: number, open: number, high?: number, low?: number): LiveTicker | null {
  if (!isPositiveFinite(price) || !isPositiveFinite(open)) return null
  const hasValidBounds = isPositiveFinite(high) && isPositiveFinite(low) && high >= low
  return {
    price,
    changePercent: (price - open) / open * 100,
    high: hasValidBounds ? high : null,
    low: hasValidBounds ? low : null,
  }
}

/** Faixa de 24 h exibida na cavidade do gráfico: prioriza o ticker e só cai nos candles se válidos. */
export function getRayRange(ticker: LiveTicker | null | undefined, closes?: readonly number[]): RayRange | null {
  if (ticker && isPositiveFinite(ticker.low) && isPositiveFinite(ticker.high) && ticker.high >= ticker.low) {
    return { low: ticker.low, high: ticker.high }
  }
  if (!closes || closes.length < 2 || closes.some(value => !isPositiveFinite(value))) return null
  return {
    low: Math.min(...closes),
    high: Math.max(...closes),
  }
}

/**
 * Posição do cartão junto ao raio: nasce à direita do cursor, espelha para a esquerda perto da
 * borda direita e prende o centro vertical abaixo da barra superior e acima do rodapé.
 */
export function composeRayCardPlacement({
  cursorX,
  cursorY,
  cardWidth,
  cardHeight,
  layerWidth,
  layerHeight,
  offsetX = DEFAULT_OFFSET_X,
  edgeMargin = DEFAULT_EDGE_MARGIN,
  topMargin = DEFAULT_TOP_MARGIN,
}: RayCardPlacementInput): RayCardPlacement {
  const isFlipped = cursorX + cardWidth + offsetX + edgeMargin > layerWidth
  const rawX = isFlipped ? cursorX - cardWidth - offsetX : cursorX + offsetX
  const maxX = Math.max(edgeMargin, layerWidth - cardWidth - edgeMargin)
  const x = Math.min(maxX, Math.max(edgeMargin, rawX))

  const halfHeight = cardHeight / 2
  const minY = topMargin + halfHeight
  const maxY = layerHeight - edgeMargin - halfHeight
  const y = minY <= maxY
    ? Math.min(maxY, Math.max(minY, cursorY))
    : Math.max(halfHeight, layerHeight / 2)

  return { x, y, isFlipped }
}
