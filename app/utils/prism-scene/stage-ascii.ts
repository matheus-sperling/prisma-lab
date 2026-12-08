// Dados puros, codificação em DataTexture RGBA8 e geometria de enquadramento das ilustrações em
// ASCII nativo nas paradas #prisma (circuito de regras no metal) e #teste (fenda temporal no leque).
// Sem imports de three.js nem DOM para rodar direto no Vitest e não puxar o three ao pacote comum.
import { ema, rsi, sma } from '#shared/engine/indicators'

export interface ScreenPoint { x: number; y: number }
/** Retângulo reto (0°) no espaço do buffer WebGL (px do buffer, y para cima). */
export interface AsciiStageRect { minX: number; minY: number; width: number; height: number }

export type StageLabelTone = 'accent' | 'cyan' | 'green' | 'red' | 'white' | 'muted'
export type StageLabelAlign = 'left' | 'center' | 'right'
export type StageRevealKey = 'chart' | 'buy' | 'sell' | 'history' | 'now' | 'demo'

export interface StageLabelSpec {
  text: string
  u: number
  v: number
  tone: StageLabelTone
  revealKey: StageRevealKey
  align: StageLabelAlign
}

export interface StageRevealState {
  ruleChart: number
  ruleRsi: number
  ruleEma: number
  ruleSignal: number
  /** 0 = replay parado; 1 = a GSAP liberou o loop de compra e venda no gráfico do prisma. */
  rulePlayback: number
  testHistory: number
  testNow: number
  testDemo: number
  testOrders: number
}

export type StageRevealPatch = Partial<StageRevealState>

/** Estado inicial: já completo para SSR, "reduzir movimento" e entradas diretas por âncora. */
export const DEFAULT_STAGE_REVEAL: Readonly<StageRevealState> = {
  ruleChart: 1,
  ruleRsi: 1,
  ruleEma: 1,
  ruleSignal: 1,
  rulePlayback: 1,
  testHistory: 1,
  testNow: 1,
  testDemo: 1,
  testOrders: 1,
}

export const COMPLETE_STAGE_REVEAL: Readonly<StageRevealState> = { ...DEFAULT_STAGE_REVEAL }

export const HIDDEN_RULE_REVEAL: Readonly<Pick<StageRevealState, 'ruleChart' | 'ruleRsi' | 'ruleEma' | 'ruleSignal' | 'rulePlayback'>> = {
  ruleChart: 0,
  ruleRsi: 0,
  ruleEma: 0,
  ruleSignal: 0,
  rulePlayback: 0,
}

export const HIDDEN_TEST_REVEAL: Readonly<Pick<StageRevealState, 'testHistory' | 'testNow' | 'testDemo' | 'testOrders'>> = {
  testHistory: 0,
  testNow: 0,
  testDemo: 0,
  testOrders: 0,
}

/** Estado inicial de revelação ao configurar a rolagem: evita flash de 1 antes da entrada da parada. */
export function composeInitialStageReveal({
  isReduced,
  isRulePassed,
  isTestPassed,
}: {
  isReduced: boolean
  isRulePassed: boolean
  isTestPassed: boolean
}): StageRevealState {
  if (isReduced) return { ...COMPLETE_STAGE_REVEAL }
  return {
    ...(isRulePassed
      ? { ruleChart: 1, ruleRsi: 1, ruleEma: 1, ruleSignal: 1, rulePlayback: 1 }
      : HIDDEN_RULE_REVEAL),
    ...(isTestPassed
      ? { testHistory: 1, testNow: 1, testDemo: 1, testOrders: 1 }
      : HIDDEN_TEST_REVEAL),
  }
}

export const RULE_DATA_SAMPLES = 64
export const RULE_DATA_ROWS = 2
export const RULE_RSI_THRESHOLD = 30
/** Sobrecompra: a venda de exemplo dispara quando o RSI(14) cruza para baixo deste nível. */
export const RULE_RSI_OVERBOUGHT = 70
/** Código de zona do RSI no canal A da linha 1 da textura da regra. */
export const RULE_ZONE_OVERBOUGHT = 128
export const RULE_ZONE_OVERSOLD = 255

const RSI_PERIOD = 14
const EMA_PERIOD = 50
const BOLLINGER_PERIOD = 20
const BOLLINGER_DEVIATION = 2
const VISIBLE_BARS = 30

/** Limites verticais das subfaixas dentro do retângulo de #prisma (v 0 = base, 1 = topo). */
export const RULE_PRICE_MIN_V = 0.38
export const RULE_PRICE_MAX_V = 0.94
export const RULE_RSI_MIN_V = 0.05
export const RULE_RSI_MAX_V = 0.29

/** Gerador pseudoaleatório com semente (mulberry32): mesma série em todo carregamento. */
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

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const toByte = (normalized: number) => Math.round(clamp(normalized, 0, 1) * 255)

/**
 * Segmentos da série sintética de exemplo: [barras, deriva por barra, amplitude do ruído].
 * A alta inicial distancia o preço da EMA(50), a ondulação intermediária mantém a abertura de
 * Bollinger proporcional e o recuo controlado leva o RSI(14) abaixo de 30 acima da EMA(50).
 */
const EXAMPLE_SEGMENTS: readonly [number, number, number][] = [
  [44, 2.5, 4],
  [12, 1.2, 2.5],
  [10, -1.0, 2.5],
  [12, 1.25, 2.2],
  [14, -1.35, 0.8],
  [8, 1.35, 2.0],
]
const EXAMPLE_SEED = 11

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

/** Reamostragem suave Catmull-Rom 1D em `t` ∈ [0..1] sobre uma série uniforme. */
function sampleCatmullRom(series: readonly number[], t: number): number {
  const maxIndex = series.length - 1
  if (maxIndex <= 0) return series[0] ?? 0
  const scaled = clamp(t, 0, 1) * maxIndex
  const index = Math.min(maxIndex - 1, Math.floor(scaled))
  const local = scaled - index
  const p0 = series[Math.max(0, index - 1)]!
  const p1 = series[index]!
  const p2 = series[index + 1]!
  const p3 = series[Math.min(maxIndex, index + 2)]!
  const local2 = local * local
  const local3 = local2 * local
  return 0.5 * (
    (2 * p1)
    + (-p0 + p2) * local
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * local2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * local3
  )
}

export type RuleSignalSide = 'buy' | 'sell'

export interface RuleSignal {
  side: RuleSignalSide
  /** Barra dentro da janela visível de 30 barras. */
  index: number
  u: number
  priceNorm: number
  emaNorm: number
  rsiNorm: number
}

export interface RuleAsciiData {
  texels: Uint8Array
  width: number
  height: number
  bandWidthRatio: number
  signalIndex: number
  signalU: number
  signalPriceNorm: number
  signalEmaNorm: number
  signalRsiNorm: number
  rsiThresholdNorm: number
  overboughtNorm: number
  emaEndNorm: number
  /** Sinais na ordem do tempo: a venda (RSI saindo da sobrecompra) e depois a compra. */
  signals: RuleSignal[]
  labels: StageLabelSpec[]
}

/**
 * Calcula os indicadores reais em #shared/engine/indicators e empacota a curva de preço, EMA(50),
 * bandas de Bollinger(20, 2) e RSI(14) em uma DataTexture 64×2 RGBA8 para leitura O(1) no shader
 * de partículas do prisma.
 */
export function composeRuleAsciiData(): RuleAsciiData {
  const closes = composeExampleCloses()
  const emaValues = ema(closes, EMA_PERIOD)
  const rsiValues = rsi(closes, RSI_PERIOD)
  const middle = sma(closes, BOLLINGER_PERIOD)
  const start = closes.length - VISIBLE_BARS
  const visible = (values: readonly (number | undefined)[]) => values.slice(start).map(value => value ?? 0)
  const price = visible(closes)
  const emaLine = visible(emaValues)
  const rsiLine = visible(rsiValues)
  const deviations = middle.slice(start).map((average, offset) => {
    const index = start + offset
    if (average === undefined) return 0
    const window = closes.slice(index - BOLLINGER_PERIOD + 1, index + 1)
    return Math.sqrt(window.reduce((sum, value) => sum + (value - average) ** 2, 0) / BOLLINGER_PERIOD)
  })
  const upper = middle.slice(start).map((average, offset) => (average ?? 0) + BOLLINGER_DEVIATION * deviations[offset]!)
  const lower = middle.slice(start).map((average, offset) => (average ?? 0) - BOLLINGER_DEVIATION * deviations[offset]!)

  const widths = upper.map((value, index) => value - lower[index]!)
  const minWidth = Math.min(...widths)
  const maxWidth = Math.max(...widths)
  const bandWidthRatio = minWidth > 0 ? maxWidth / minWidth : Number.POSITIVE_INFINITY

  const minPrice = Math.min(...price, ...emaLine, ...lower)
  const maxPrice = Math.max(...price, ...emaLine, ...upper)
  const priceSpan = Math.max(1e-6, maxPrice - minPrice)
  // Reserva 8% de folga vertical dentro da subfaixa para nenhuma curva encostar nas bordas.
  const normalizePrice = (value: number) => 0.08 + ((value - minPrice) / priceSpan) * 0.84

  const priceNormSeries = price.map(normalizePrice)
  const emaNormSeries = emaLine.map(normalizePrice)
  const upperNormSeries = upper.map(normalizePrice)
  const lowerNormSeries = lower.map(normalizePrice)
  const rsiNormSeries = rsiLine.map(value => clamp(value / 100, 0.02, 0.98))

  const signalIndex = rsiLine.findIndex((value, index) => value < RULE_RSI_THRESHOLD && price[index]! > emaLine[index]!)
  const sellIndex = rsiLine.findIndex((value, index) => index > 0 && rsiLine[index - 1]! >= RULE_RSI_OVERBOUGHT && value < RULE_RSI_OVERBOUGHT)
  const composeSignal = (side: RuleSignalSide, index: number): RuleSignal => ({
    side,
    index,
    u: index / (VISIBLE_BARS - 1),
    priceNorm: priceNormSeries[index]!,
    emaNorm: emaNormSeries[index]!,
    rsiNorm: rsiNormSeries[index]!,
  })
  const buySignal = composeSignal('buy', signalIndex)
  const sellSignal = composeSignal('sell', sellIndex)
  const signals = [sellSignal, buySignal].sort((first, second) => first.index - second.index)
  const signalU = buySignal.u
  const signalPriceNorm = buySignal.priceNorm
  const signalEmaNorm = buySignal.emaNorm
  const signalRsiNorm = buySignal.rsiNorm
  const rsiThresholdNorm = RULE_RSI_THRESHOLD / 100
  const overboughtNorm = RULE_RSI_OVERBOUGHT / 100
  const emaEndNorm = emaNormSeries[VISIBLE_BARS - 1]!

  const sampledPrice: number[] = []
  const sampledEma: number[] = []
  const sampledUpper: number[] = []
  const sampledLower: number[] = []
  const sampledRsi: number[] = []

  for (let column = 0; column < RULE_DATA_SAMPLES; column++) {
    const u = column / (RULE_DATA_SAMPLES - 1)
    sampledPrice.push(clamp(sampleCatmullRom(priceNormSeries, u), 0.05, 0.95))
    sampledEma.push(clamp(sampleCatmullRom(emaNormSeries, u), 0.05, 0.95))
    const upperSample = clamp(sampleCatmullRom(upperNormSeries, u), 0.08, 0.96)
    const lowerSample = clamp(sampleCatmullRom(lowerNormSeries, u), 0.04, upperSample - 0.03)
    sampledUpper.push(upperSample)
    sampledLower.push(lowerSample)
    sampledRsi.push(clamp(sampleCatmullRom(rsiNormSeries, u), 0.02, 0.98))
  }

  const texels = new Uint8Array(RULE_DATA_SAMPLES * RULE_DATA_ROWS * 4)
  for (let column = 0; column < RULE_DATA_SAMPLES; column++) {
    const row0 = column * 4
    texels[row0] = toByte(sampledPrice[column]!)
    texels[row0 + 1] = toByte(sampledEma[column]!)
    texels[row0 + 2] = toByte(sampledUpper[column]!)
    texels[row0 + 3] = toByte(sampledLower[column]!)

    const prevIndex = Math.max(0, column - 1)
    const nextIndex = Math.min(RULE_DATA_SAMPLES - 1, column + 1)
    const deltaU = Math.max(1e-4, (nextIndex - prevIndex) / (RULE_DATA_SAMPLES - 1))
    // Declive em coordenadas do retângulo: codifica o ângulo real da curva para os traços - / \.
    const priceSlope = (sampledPrice[nextIndex]! - sampledPrice[prevIndex]!) / deltaU * 0.56
    const emaSlope = (sampledEma[nextIndex]! - sampledEma[prevIndex]!) / deltaU * 0.56
    const row1 = (RULE_DATA_SAMPLES + column) * 4
    texels[row1] = toByte(sampledRsi[column]!)
    texels[row1 + 1] = toByte(0.5 + clamp(priceSlope, -1, 1) * 0.5)
    texels[row1 + 2] = toByte(0.5 + clamp(emaSlope, -1, 1) * 0.5)
    const rsiSample = sampledRsi[column]!
    texels[row1 + 3] = rsiSample < rsiThresholdNorm ? RULE_ZONE_OVERSOLD : rsiSample > overboughtNorm ? RULE_ZONE_OVERBOUGHT : 0
  }

  const toPriceV = (norm: number) => RULE_PRICE_MIN_V + norm * (RULE_PRICE_MAX_V - RULE_PRICE_MIN_V)
  const toRsiV = (norm: number) => RULE_RSI_MIN_V + norm * (RULE_RSI_MAX_V - RULE_RSI_MIN_V)
  const emaLabelV = clamp(toPriceV(emaEndNorm) - 0.08, RULE_PRICE_MIN_V + 0.04, RULE_PRICE_MAX_V - 0.06)
  const buyLabelV = clamp(toPriceV(signalPriceNorm) + 0.14, RULE_PRICE_MIN_V + 0.16, RULE_PRICE_MAX_V - 0.02)
  // A venda acontece logo após o topo: o rótulo fica abaixo da curva, à direita da mira, sobre a descida.
  const sellLabelV = clamp(toPriceV(sellSignal.priceNorm) - 0.13, RULE_PRICE_MIN_V + 0.05, RULE_PRICE_MAX_V - 0.06)

  const labels: StageLabelSpec[] = [
    { text: 'EMA(50)', u: 0.99, v: emaLabelV, tone: 'cyan', revealKey: 'chart', align: 'right' },
    { text: 'RSI(14)', u: 0.01, v: RULE_RSI_MAX_V + 0.015, tone: 'muted', revealKey: 'chart', align: 'left' },
    { text: '30', u: 0.99, v: toRsiV(rsiThresholdNorm), tone: 'muted', revealKey: 'chart', align: 'right' },
    { text: '70', u: 0.99, v: toRsiV(overboughtNorm), tone: 'muted', revealKey: 'chart', align: 'right' },
    { text: 'VENDA', u: clamp(sellSignal.u + 0.03, 0.06, 0.6), v: sellLabelV, tone: 'red', revealKey: 'sell', align: 'left' },
    { text: 'COMPRA', u: clamp(signalU + 0.02, 0.25, 0.72), v: buyLabelV, tone: 'accent', revealKey: 'buy', align: 'left' },
  ]

  return {
    texels,
    width: RULE_DATA_SAMPLES,
    height: RULE_DATA_ROWS,
    bandWidthRatio,
    signalIndex,
    signalU,
    signalPriceNorm,
    signalEmaNorm,
    signalRsiNorm,
    rsiThresholdNorm,
    overboughtNorm,
    emaEndNorm,
    signals,
    labels,
  }
}

/** Replay em loop do gráfico de #prisma: varredura, pausa com tudo aceso e apagamento. */
export const RULE_PLAYBACK_SWEEP_SECONDS = 5
export const RULE_PLAYBACK_HOLD_SECONDS = 1.2
export const RULE_PLAYBACK_FADE_SECONDS = 0.6
export const RULE_PLAYBACK_CYCLE_SECONDS = RULE_PLAYBACK_SWEEP_SECONDS + RULE_PLAYBACK_HOLD_SECONDS + RULE_PLAYBACK_FADE_SECONDS

/** Explosão de grãos a cada sinal: frente da onda de choque e empurrão dos glifos (px CSS). */
export const RULE_BURST_SPEED_PX = 1100
export const RULE_BURST_ACCELERATION = 19000
export const RULE_BURST_DECAY_SECONDS = 0.75
export const RULE_BURST_DURATION_SECONDS = 1.3

export interface RuleBurst {
  /** Raio da frente da onda em px do buffer. */
  radius: number
  /** Aceleração radial na frente da onda em px do buffer por s²; 0 sem explosão. */
  strength: number
}

/** Onda de choque que sai do ponto do sinal e arremessa os glifos do prisma; a mola do sopro os traz de volta. */
export function getRuleBurst(age: number, pixelRatio: number): RuleBurst {
  if (!Number.isFinite(age) || age < 0 || age > RULE_BURST_DURATION_SECONDS) return { radius: 0, strength: 0 }
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
  return {
    radius: age * RULE_BURST_SPEED_PX * ratio,
    strength: RULE_BURST_ACCELERATION * ratio * Math.exp(-age / RULE_BURST_DECAY_SECONDS),
  }
}

export interface RulePlaybackFrame {
  /** Posição do cursor do replay em [0..1] da largura do gráfico. */
  headU: number
  /** 1 durante a varredura e a pausa; cai a 0 no apagamento do fim do ciclo. */
  fade: number
  /** Segundos desde que o cursor cruzou cada sinal neste ciclo; -1 se ainda não cruzou. */
  sellAge: number
  buyAge: number
  /** Número do ciclo atual, para disparar efeitos uma vez por volta. */
  cycleIndex: number
}

export function getRulePlaybackFrame(elapsedSeconds: number, signals: readonly RuleSignal[]): RulePlaybackFrame {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  const cycleIndex = Math.floor(elapsed / RULE_PLAYBACK_CYCLE_SECONDS)
  const cycleTime = elapsed - cycleIndex * RULE_PLAYBACK_CYCLE_SECONDS
  const headU = Math.min(1, cycleTime / RULE_PLAYBACK_SWEEP_SECONDS)
  const fadeStart = RULE_PLAYBACK_SWEEP_SECONDS + RULE_PLAYBACK_HOLD_SECONDS
  const fade = cycleTime <= fadeStart ? 1 : clamp(1 - (cycleTime - fadeStart) / RULE_PLAYBACK_FADE_SECONDS, 0, 1)
  const getAge = (side: RuleSignalSide) => {
    const signal = signals.find(item => item.side === side)
    if (!signal) return -1
    const crossTime = signal.u * RULE_PLAYBACK_SWEEP_SECONDS
    return cycleTime >= crossTime ? cycleTime - crossTime : -1
  }
  return { headU, fade, sellAge: getAge('sell'), buyAge: getAge('buy'), cycleIndex }
}

export const TIMELINE_HISTORY_BARS = 22
export const TIMELINE_GAP_SLOTS = 2
export const TIMELINE_DEMO_BARS = 6
export const TIMELINE_SLOTS = TIMELINE_HISTORY_BARS + TIMELINE_GAP_SLOTS + TIMELINE_DEMO_BARS
export const TIMELINE_DATA_ROWS = 2
/** Posição horizontal normalizada da fenda vertical AGORA (meio exato dos 2 slots de vão). */
export const TIMELINE_NOW_U = (TIMELINE_HISTORY_BARS + TIMELINE_GAP_SLOTS * 0.5) / TIMELINE_SLOTS

const TIMELINE_SEED = 10
const BACKTEST_MARKS: readonly { index: number; side: 'buy' | 'sell' }[] = [
  { index: 3, side: 'sell' },
  { index: 9, side: 'buy' },
  { index: 16, side: 'sell' },
  { index: 20, side: 'buy' },
]
const DEMO_ORDERS: readonly { index: number; side: 'buy' | 'sell' }[] = [
  { index: 1, side: 'buy' },
  { index: 4, side: 'sell' },
]

export interface DemoOrderAnchor {
  u: number
  v: number
  isBuy: boolean
}

export interface TestTimelineAsciiData {
  texels: Uint8Array
  width: number
  height: number
  nowU: number
  demoOrders: readonly DemoOrderAnchor[]
  labels: StageLabelSpec[]
}

/**
 * Empacota a linha do tempo ilustrativa (#teste) em uma DataTexture 30×2 RGBA8:
 * slots 0..21 = histórico (Backtest), 22..23 = vão limpo em volta de AGORA, 24..29 = conta Demo.
 */
export function composeTestTimelineAsciiData(): TestTimelineAsciiData {
  const random = createRandom(TIMELINE_SEED)
  const barCount = TIMELINE_HISTORY_BARS + TIMELINE_DEMO_BARS
  const closes = Array.from(
    { length: barCount + 1 },
    (_, index) => 100 + Math.sin((index - 1) * 0.48) * 6 + index * 0.22 + (random() - 0.5) * 2.2,
  )
  const bars = closes.slice(1).map((close, index) => {
    const open = closes[index]!
    return {
      open,
      close,
      high: Math.max(open, close) + 0.45 + random() * 1.15,
      low: Math.min(open, close) - 0.45 - random() * 1.15,
    }
  })

  const min = Math.min(...bars.map(bar => bar.low))
  const max = Math.max(...bars.map(bar => bar.high))
  const span = Math.max(1e-6, max - min)
  // Faixa vertical [0.16..0.84] deixa espaço limpo acima e abaixo para os marcadores * e os rótulos.
  const toNormY = (value: number) => 0.16 + ((value - min) / span) * 0.68

  const markBySlot = new Map<number, 'buy' | 'sell'>()
  for (const mark of BACKTEST_MARKS) markBySlot.set(mark.index, mark.side)
  const demoStartSlot = TIMELINE_HISTORY_BARS + TIMELINE_GAP_SLOTS
  for (const order of DEMO_ORDERS) markBySlot.set(demoStartSlot + order.index, order.side)

  const texels = new Uint8Array(TIMELINE_SLOTS * TIMELINE_DATA_ROWS * 4)
  const demoOrders: DemoOrderAnchor[] = []

  for (let barIndex = 0; barIndex < barCount; barIndex++) {
    const bar = bars[barIndex]!
    const isDemo = barIndex >= TIMELINE_HISTORY_BARS
    const slot = isDemo ? demoStartSlot + (barIndex - TIMELINE_HISTORY_BARS) : barIndex
    const rawBodyBottom = toNormY(Math.min(bar.open, bar.close))
    const rawBodyTop = toNormY(Math.max(bar.open, bar.close))
    // Corpo mínimo garante ao menos 1 célula ASCII visível mesmo em dojis.
    const bodyMid = (rawBodyBottom + rawBodyTop) * 0.5
    const halfBody = Math.max(0.025, (rawBodyTop - rawBodyBottom) * 0.5)
    const wickBottom = clamp(toNormY(bar.low), 0.12, 0.88)
    const wickTop = clamp(toNormY(bar.high), wickBottom + 0.04, 0.90)
    const bodyBottom = clamp(bodyMid - halfBody, wickBottom, wickTop - 0.02)
    const bodyTop = clamp(bodyMid + halfBody, bodyBottom + 0.02, wickTop)

    const row0 = slot * 4
    texels[row0] = toByte(bodyBottom)
    texels[row0 + 1] = toByte(bodyTop)
    texels[row0 + 2] = toByte(wickBottom)
    texels[row0 + 3] = toByte(wickTop)

    const side = markBySlot.get(slot)
    const row1 = (TIMELINE_SLOTS + slot) * 4
    texels[row1] = 255
    texels[row1 + 1] = bar.close >= bar.open ? 255 : 0
    texels[row1 + 2] = isDemo ? 255 : 0
    texels[row1 + 3] = side === 'buy' ? 128 : side === 'sell' ? 255 : 0

    if (isDemo && side) {
      demoOrders.push({
        u: (slot + 0.5) / TIMELINE_SLOTS,
        v: side === 'buy' ? clamp(wickBottom - 0.075, 0.08, 0.90) : clamp(wickTop + 0.075, 0.08, 0.90),
        isBuy: side === 'buy',
      })
    }
  }

  const labels: StageLabelSpec[] = [
    { text: 'BACKTEST', u: 0.01, v: 0.97, tone: 'muted', revealKey: 'history', align: 'left' },
    { text: 'AGORA', u: TIMELINE_NOW_U, v: 0.02, tone: 'white', revealKey: 'now', align: 'center' },
    { text: 'DEMO', u: 0.99, v: 0.97, tone: 'green', revealKey: 'demo', align: 'right' },
  ]

  return {
    texels,
    width: TIMELINE_SLOTS,
    height: TIMELINE_DATA_ROWS,
    nowU: TIMELINE_NOW_U,
    demoOrders,
    labels,
  }
}

const EMPTY_RECT: AsciiStageRect = { minX: 0, minY: 0, width: 0, height: 0 }

function isFinitePoint(point: ScreenPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
}

/**
 * Inscreve um retângulo reto (0°) estritamente dentro do triângulo projetado da face do prisma
 * (coordenadas em px CSS, y para baixo) e o devolve em px do buffer WebGL (y para cima).
 * Garante margem visível de cromo metálico nas três arestas em qualquer resolução.
 */
export function composePrismAsciiRect(
  apex: ScreenPoint,
  bottomLeft: ScreenPoint,
  bottomRight: ScreenPoint,
  layerHeight: number,
  pixelRatio: number,
): AsciiStageRect {
  if (
    !isFinitePoint(apex)
    || !isFinitePoint(bottomLeft)
    || !isFinitePoint(bottomRight)
    || !Number.isFinite(layerHeight)
    || layerHeight <= 0
    || !Number.isFinite(pixelRatio)
    || pixelRatio <= 0
  ) {
    return { ...EMPTY_RECT }
  }

  const baseY = Math.min(bottomLeft.y, bottomRight.y)
  const triangleHeight = baseY - apex.y
  if (triangleHeight < 80) return { ...EMPTY_RECT }

  // Faixa média-inferior onde o triângulo equilátero oferece maior largura útil mantendo o ápice livre.
  const topFraction = 0.50
  const bottomFraction = 0.90
  const rectTop = apex.y + triangleHeight * topFraction
  const rectBottom = apex.y + triangleHeight * bottomFraction

  const leftAtTop = apex.x + (bottomLeft.x - apex.x) * ((rectTop - apex.y) / Math.max(1, bottomLeft.y - apex.y))
  const rightAtTop = apex.x + (bottomRight.x - apex.x) * ((rectTop - apex.y) / Math.max(1, bottomRight.y - apex.y))
  const leftAtBottom = apex.x + (bottomLeft.x - apex.x) * ((rectBottom - apex.y) / Math.max(1, bottomLeft.y - apex.y))
  const rightAtBottom = apex.x + (bottomRight.x - apex.x) * ((rectBottom - apex.y) / Math.max(1, bottomRight.y - apex.y))

  const innerLeftBound = Math.max(leftAtTop, leftAtBottom)
  const innerRightBound = Math.min(rightAtTop, rightAtBottom)
  const rawSpan = innerRightBound - innerLeftBound
  // Folga horizontal proporcional (mínimo 16 px) para preservar borda metálica visível mesmo em telas menores sob inclinação máxima.
  const sideInset = Math.max(16, rawSpan * 0.065)
  const rectLeft = innerLeftBound + sideInset
  const rectRight = innerRightBound - sideInset
  const cssWidth = rectRight - rectLeft
  const cssHeight = rectBottom - rectTop

  if (cssWidth < 80 || cssHeight < 60) return { ...EMPTY_RECT }

  return {
    minX: rectLeft * pixelRatio,
    minY: (layerHeight - rectBottom) * pixelRatio,
    width: cssWidth * pixelRatio,
    height: cssHeight * pixelRatio,
  }
}

const BEAM_LEFT_MARGIN = 24
const BEAM_RIGHT_MARGIN = 68
const BEAM_TOP_MARGIN = 76
const BEAM_BOTTOM_MARGIN = 28
const BEAM_TEXT_SAFE_FRACTION = 0.45

/**
 * Faixa horizontal reta (0°) da linha do tempo no feixe (#teste), em px do buffer WebGL (y para cima),
 * centrada na âncora 3D projetada e presa longe da coluna de texto, da topbar e do trilho direito.
 */
export function composeBeamAsciiRect(
  anchor: ScreenPoint,
  layerWidth: number,
  layerHeight: number,
  pixelRatio: number,
): AsciiStageRect {
  const safeWidth = Number.isFinite(layerWidth) && layerWidth > 0 ? layerWidth : 1280
  const safeHeight = Number.isFinite(layerHeight) && layerHeight > 0 ? layerHeight : 720
  const safeRatio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1

  const cssWidth = Math.min(640, Math.max(260, safeWidth * 0.45))
  const cssHeight = Math.min(286, Math.max(176, safeHeight * 0.34))

  const maxLeft = Math.max(BEAM_LEFT_MARGIN, safeWidth - BEAM_RIGHT_MARGIN - cssWidth)
  const desiredMinLeft = Math.max(BEAM_LEFT_MARGIN, Math.round(safeWidth * BEAM_TEXT_SAFE_FRACTION))
  const minLeft = Math.min(desiredMinLeft, maxLeft)

  const maxTop = Math.max(BEAM_TOP_MARGIN, safeHeight - BEAM_BOTTOM_MARGIN - cssHeight)
  const minTop = Math.min(BEAM_TOP_MARGIN, maxTop)

  const rawLeft = Number.isFinite(anchor.x) ? anchor.x - cssWidth * 0.5 : (minLeft + maxLeft) * 0.5
  // Sobe suavemente para centralizar a linha do tempo na faixa ótica da coluna de texto.
  const rawTop = Number.isFinite(anchor.y) ? anchor.y - cssHeight * 0.56 : (minTop + maxTop) * 0.5

  const clampedLeft = clamp(rawLeft, minLeft, maxLeft)
  const clampedTop = clamp(rawTop, minTop, maxTop)
  const bottomCss = clampedTop + cssHeight

  return {
    minX: clampedLeft * safeRatio,
    minY: (safeHeight - bottomCss) * safeRatio,
    width: cssWidth * safeRatio,
    height: cssHeight * safeRatio,
  }
}
