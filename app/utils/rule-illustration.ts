// Ilustrações da landing desenhadas por cima da cena do prisma: a regra de exemplo agindo sobre um
// gráfico (parada das regras) e a linha do tempo do backtest à conta Demo (parada do teste).
// Tudo vem de séries sintéticas fixas: é exemplo, não resultado. Os indicadores são os do motor
// do laboratório (shared/engine/indicators), então o sinal sai da mesma conta que o lab faz.
import { ema, rsi, sma } from '../../shared/engine/indicators'

export interface IllustrationPoint { x: number; y: number }
interface Box { left: number; right: number; top: number; bottom: number }

/** Caixa do SVG da regra: o triângulo da face do prisma (ápice no meio do topo, base embaixo). */
export const RULE_STAGE_WIDTH = 300
export const RULE_STAGE_HEIGHT = 260
/** Gráfico de preço e painel do RSI, encaixados por dentro do triângulo. */
export const RULE_PRICE_BOX: Box = { left: 84, right: 220, top: 128, bottom: 194 }
export const RULE_RSI_BOX: Box = { left: 72, right: 232, top: 208, bottom: 242 }
export const RULE_RSI_THRESHOLD = 30
const RSI_PERIOD = 14
const EMA_PERIOD = 50
const BOLLINGER_PERIOD = 20
const BOLLINGER_DEVIATION = 2
/** Barras visíveis no gráfico (o resto da série só aquece os indicadores). */
const VISIBLE_BARS = 30

/** Gerador pseudoaleatório com semente (mulberry32): a mesma série em todo carregamento. */
function createRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Trechos da série de exemplo: [barras, deriva por barra, amplitude do ruído]. Lateral, alta forte,
 * lateral curta, um recuo longo e firme (o RSI cai abaixo de 30 sem o preço perder a EMA de 50, que
 * ficou para trás na alta) e a retomada. A semente e os números foram escolhidos para isso acontecer.
 */
const EXAMPLE_SEGMENTS: readonly [number, number, number][] = [[40, 0, 3], [36, 3.2, 3], [14, 0, 3.5], [15, -1.6, 0.8], [8, 1.3, 3]]
const EXAMPLE_SEED = 9

export function composeExampleCloses(): number[] {
  const random = createRandom(EXAMPLE_SEED)
  const closes: number[] = []
  let price = 100
  for (const [bars, drift, noise] of EXAMPLE_SEGMENTS) {
    for (let index = 0; index < bars; index++) {
      price += drift + (random() - 0.5) * noise
      closes.push(price)
    }
  }
  return closes
}

/** Caixa do SVG da linha do tempo do teste e onde fica o "agora" (o histórico à esquerda, a Demo à direita). */
export const TIMELINE_WIDTH = 440
export const TIMELINE_HEIGHT = 118
const TIMELINE_CHART: Box = { left: 8, right: 432, top: 30, bottom: 100 }
const HISTORY_BARS = 26
const DEMO_BARS = 6
/**
 * Barras do histórico com marca de backtest (compras nos vales e vendas nos picos da onda da série)
 * e barras da Demo com ordem (índices dentro de cada lado).
 */
const BACKTEST_MARKS: readonly { index: number; side: TradeSide }[] = [
  { index: 3, side: 'sell' }, { index: 10, side: 'buy' }, { index: 17, side: 'sell' }, { index: 24, side: 'buy' },
]
const DEMO_ORDERS: readonly { index: number; side: TradeSide }[] = [{ index: 1, side: 'buy' }, { index: 4, side: 'sell' }]

export type TradeSide = 'buy' | 'sell'
export interface CandleShape { x: number; width: number; bodyTop: number; bodyHeight: number; wickTop: number; wickBottom: number; isUp: boolean }
export interface TradeMark { x: number; y: number; side: TradeSide }
export interface TestTimeline {
  historyCandles: CandleShape[]
  demoCandles: CandleShape[]
  backtestMarks: TradeMark[]
  demoOrders: TradeMark[]
  nowX: number
}

/**
 * Linha do tempo da parada do teste: candles do histórico com as marcas do backtest, o "agora" e as
 * primeiras barras na conta Demo com as ordens. A última barra da Demo é a que está se formando.
 */
export function composeTestTimeline(): TestTimeline {
  const random = createRandom(EXAMPLE_SEED + 1)
  // Onda com leve alta: vales e picos claros, para as marcas do backtest caírem onde se espera.
  const closes = Array.from({ length: HISTORY_BARS + DEMO_BARS + 1 }, (_, index) => 100 + Math.sin((index - 1) * 0.45) * 6 + index * 0.2 + (random() - 0.5) * 2.4)
  const bars = closes.slice(1).map((close, index) => {
    const open = closes[index]!
    return { open, close, high: Math.max(open, close) + random() * 1.4, low: Math.min(open, close) - random() * 1.4 }
  })
  const min = Math.min(...bars.map(bar => bar.low))
  const max = Math.max(...bars.map(bar => bar.high))
  const toY = (value: number) => TIMELINE_CHART.bottom - (value - min) / (max - min) * (TIMELINE_CHART.bottom - TIMELINE_CHART.top)
  // Um respiro entre o histórico e a Demo, onde fica o divisor do "agora".
  const gap = 22
  const step = (TIMELINE_CHART.right - TIMELINE_CHART.left - gap) / bars.length
  const toX = (index: number) => TIMELINE_CHART.left + (index + 0.5) * step + (index >= HISTORY_BARS ? gap : 0)
  const width = step * 0.56
  const candles: CandleShape[] = bars.map((bar, index) => {
    const bodyTop = toY(Math.max(bar.open, bar.close))
    return {
      x: toX(index),
      width,
      bodyTop,
      bodyHeight: Math.max(1.2, toY(Math.min(bar.open, bar.close)) - bodyTop),
      wickTop: toY(bar.high),
      wickBottom: toY(bar.low),
      isUp: bar.close >= bar.open,
    }
  })
  const toMark = (offset: number) => ({ index, side }: { index: number; side: TradeSide }): TradeMark => {
    const candle = candles[offset + index]!
    return { x: candle.x, y: side === 'buy' ? candle.wickBottom + 7 : candle.wickTop - 7, side }
  }
  return {
    historyCandles: candles.slice(0, HISTORY_BARS),
    demoCandles: candles.slice(HISTORY_BARS),
    backtestMarks: BACKTEST_MARKS.map(toMark(0)),
    demoOrders: DEMO_ORDERS.map(toMark(HISTORY_BARS)),
    nowX: TIMELINE_CHART.left + HISTORY_BARS * step + gap / 2,
  }
}

const toPath = (points: readonly IllustrationPoint[]) => points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')

export interface RuleIllustration {
  pricePath: string
  emaPath: string
  /** Faixa entre as bandas de Bollinger (caminho fechado). */
  bandPath: string
  rsiPath: string
  /** Trecho do RSI abaixo de 30 (o que a primeira condição enxerga). */
  rsiLowPath: string
  rsiThresholdY: number
  /** Barra do sinal (índice entre as visíveis), o ponto do preço e o do RSI nela. */
  signalIndex: number
  signalPoint: IllustrationPoint
  signalEmaPoint: IllustrationPoint
  signalRsiPoint: IllustrationPoint
  /** Onde o pulso sai do triângulo: o ponto de saída do leque na face direita. */
  exitPoint: IllustrationPoint
}

/**
 * Gráfico da parada das regras em coordenadas do SVG da face. O sinal é a primeira barra visível
 * em que RSI(14) < 30 e o preço está acima da EMA(50), como na regra de exemplo da landing.
 */
export function composeRuleIllustration(exitRatio: number): RuleIllustration {
  const closes = composeExampleCloses()
  const emaValues = ema(closes, EMA_PERIOD)
  const rsiValues = rsi(closes, RSI_PERIOD)
  const middle = sma(closes, BOLLINGER_PERIOD)
  const start = closes.length - VISIBLE_BARS
  const visible = (values: readonly (number | undefined)[]) => values.slice(start).map(value => value ?? Number.NaN)
  const price = visible(closes)
  const emaLine = visible(emaValues)
  const rsiLine = visible(rsiValues)
  const deviations = middle.slice(start).map((average, offset) => {
    const index = start + offset
    if (average === undefined) return Number.NaN
    const window = closes.slice(index - BOLLINGER_PERIOD + 1, index + 1)
    return Math.sqrt(window.reduce((sum, value) => sum + (value - average) ** 2, 0) / BOLLINGER_PERIOD)
  })
  const upper = middle.slice(start).map((average, offset) => (average ?? Number.NaN) + BOLLINGER_DEVIATION * deviations[offset]!)
  const lower = middle.slice(start).map((average, offset) => (average ?? Number.NaN) - BOLLINGER_DEVIATION * deviations[offset]!)

  const min = Math.min(...price, ...emaLine, ...lower)
  const max = Math.max(...price, ...emaLine, ...upper)
  const stepX = (RULE_PRICE_BOX.right - RULE_PRICE_BOX.left) / (VISIBLE_BARS - 1)
  const toX = (index: number) => RULE_PRICE_BOX.left + index * stepX
  const rsiStepX = (RULE_RSI_BOX.right - RULE_RSI_BOX.left) / (VISIBLE_BARS - 1)
  const toRsiX = (index: number) => RULE_RSI_BOX.left + index * rsiStepX
  const toPriceY = (value: number) => RULE_PRICE_BOX.bottom - (value - min) / (max - min) * (RULE_PRICE_BOX.bottom - RULE_PRICE_BOX.top)
  const toRsiY = (value: number) => RULE_RSI_BOX.bottom - value / 100 * (RULE_RSI_BOX.bottom - RULE_RSI_BOX.top)
  const pricePoints = price.map((value, index) => ({ x: toX(index), y: toPriceY(value) }))
  const emaPoints = emaLine.map((value, index) => ({ x: toX(index), y: toPriceY(value) }))
  const rsiPoints = rsiLine.map((value, index) => ({ x: toRsiX(index), y: toRsiY(value) }))
  const upperPoints = upper.map((value, index) => ({ x: toX(index), y: toPriceY(value) }))
  const lowerPoints = lower.map((value, index) => ({ x: toX(index), y: toPriceY(value) })).reverse()

  const signalIndex = rsiLine.findIndex((value, index) => value < RULE_RSI_THRESHOLD && price[index]! > emaLine[index]!)
  // Trecho abaixo de 30: da barra anterior à primeira abaixo até a seguinte à última, para o traço encostar na linha.
  const lowIndexes = rsiLine.flatMap((value, index) => value < RULE_RSI_THRESHOLD ? [index] : [])
  const lowFrom = Math.max(0, (lowIndexes[0] ?? 0) - 1)
  const lowTo = Math.min(VISIBLE_BARS - 1, (lowIndexes[lowIndexes.length - 1] ?? 0) + 1)

  return {
    pricePath: toPath(pricePoints),
    emaPath: toPath(emaPoints),
    bandPath: `${toPath([...upperPoints, ...lowerPoints])} Z`,
    rsiPath: toPath(rsiPoints),
    rsiLowPath: lowIndexes.length ? toPath(rsiPoints.slice(lowFrom, lowTo + 1)) : '',
    rsiThresholdY: Number(toRsiY(RULE_RSI_THRESHOLD).toFixed(1)),
    signalIndex,
    signalPoint: pricePoints[signalIndex]!,
    signalEmaPoint: emaPoints[signalIndex]!,
    signalRsiPoint: rsiPoints[signalIndex]!,
    // Na face, o ponto de saída fica a `exitRatio` do caminho entre a base direita e o ápice.
    exitPoint: { x: RULE_STAGE_WIDTH - exitRatio * RULE_STAGE_WIDTH / 2, y: RULE_STAGE_HEIGHT * (1 - exitRatio) },
  }
}

/**
 * Transformação CSS (matrix) que leva o SVG da regra (ápice no meio do topo, base embaixo) para o
 * triângulo da face projetado na tela. Afim: ignora a perspectiva dentro da face, que é pequena.
 */
export function composeFaceMatrix(apex: IllustrationPoint, bottomLeft: IllustrationPoint, bottomRight: IllustrationPoint): string {
  const axisX = { x: (bottomRight.x - bottomLeft.x) / RULE_STAGE_WIDTH, y: (bottomRight.y - bottomLeft.y) / RULE_STAGE_WIDTH }
  const baseMiddle = { x: (bottomLeft.x + bottomRight.x) / 2, y: (bottomLeft.y + bottomRight.y) / 2 }
  const axisY = { x: (baseMiddle.x - apex.x) / RULE_STAGE_HEIGHT, y: (baseMiddle.y - apex.y) / RULE_STAGE_HEIGHT }
  const offsetX = bottomLeft.x - axisY.x * RULE_STAGE_HEIGHT
  const offsetY = bottomLeft.y - axisY.y * RULE_STAGE_HEIGHT
  return `matrix(${[axisX.x, axisX.y, axisY.x, axisY.y, offsetX, offsetY].map(value => value.toFixed(4)).join(', ')})`
}

/** Giro máximo da linha do tempo (radianos): seguir o raio sem virar texto inclinado demais. */
export const TIMELINE_MAX_ANGLE = 0.1
const TIMELINE_EDGE_MARGIN = 20

/**
 * Posição da linha do tempo: centrada no ponto do raio, girada no sentido dele na tela (limitado) e
 * presa dentro da camada, com margem.
 */
export function composeTimelineTransform(anchor: IllustrationPoint, toward: IllustrationPoint, layerWidth: number, layerHeight: number): string {
  const angle = Math.max(-TIMELINE_MAX_ANGLE, Math.min(TIMELINE_MAX_ANGLE, Math.atan2(toward.y - anchor.y, toward.x - anchor.x)))
  const clampAxis = (value: number, size: number, layer: number) => Math.min(Math.max(value, size / 2 + TIMELINE_EDGE_MARGIN), Math.max(size / 2 + TIMELINE_EDGE_MARGIN, layer - size / 2 - TIMELINE_EDGE_MARGIN))
  const x = clampAxis(anchor.x, TIMELINE_WIDTH, layerWidth) - TIMELINE_WIDTH / 2
  const y = clampAxis(anchor.y, TIMELINE_HEIGHT, layerHeight) - TIMELINE_HEIGHT / 2
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${angle.toFixed(4)}rad)`
}
