// Dados puros, codificação em DataTexture RGBA8 e geometria de enquadramento das ilustrações em
// ASCII nativo nas paradas #prisma (circuito de regras no metal) e #teste (fenda temporal no leque).
// Sem imports de three.js nem DOM para rodar direto no Vitest e não puxar o three ao pacote comum.
import { ema, rsi, sma } from '#shared/engine/indicators'

export interface ScreenPoint { x: number; y: number }
/** Retângulo reto (0°) no espaço do buffer WebGL (px do buffer, y para cima). */
export interface AsciiStageRect { minX: number; minY: number; width: number; height: number }

export type StageLabelTone = 'accent' | 'cyan' | 'green' | 'red' | 'white' | 'muted'
export type StageLabelAlign = 'left' | 'center' | 'right'
export type StageLabelSize = 'primary' | 'secondary'
export type StageRevealKey = 'chart' | 'buy' | 'sell' | 'history' | 'now' | 'demo' | 'order'

export interface StageLabelSpec {
  text: string
  u: number
  v: number
  tone: StageLabelTone
  revealKey: StageRevealKey
  align: StageLabelAlign
  size?: StageLabelSize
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
  /** 0 = lente fechada antes da entrada; 1 = a GSAP liberou a varredura e abertura da lente em #teste. */
  testPlayback: number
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
  testPlayback: 1,
}

export const COMPLETE_STAGE_REVEAL: Readonly<StageRevealState> = { ...DEFAULT_STAGE_REVEAL }

export const HIDDEN_RULE_REVEAL: Readonly<Pick<StageRevealState, 'ruleChart' | 'ruleRsi' | 'ruleEma' | 'ruleSignal' | 'rulePlayback'>> = {
  ruleChart: 0,
  ruleRsi: 0,
  ruleEma: 0,
  ruleSignal: 0,
  rulePlayback: 0,
}

export const HIDDEN_TEST_REVEAL: Readonly<Pick<StageRevealState, 'testHistory' | 'testNow' | 'testDemo' | 'testOrders' | 'testPlayback'>> = {
  testHistory: 0,
  testNow: 0,
  testDemo: 0,
  testOrders: 0,
  testPlayback: 0,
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
      ? { testHistory: 1, testNow: 1, testDemo: 1, testOrders: 1, testPlayback: 1 }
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

export interface TestCandle {
  open: number
  high: number
  low: number
  close: number
  openTime: number
  closeTime: number
}

export interface TestLiveMarketSnapshot {
  /** true somente quando há dados reais recebidos da Binance; false no fallback determinístico. */
  isLiveConnected: boolean
  /** Exatamente 18 candles fechados de 1 min do histórico (Backtest). */
  historyCandles: readonly TestCandle[]
  /** Candle real atual de 1 min em formação (Demo ao vivo). */
  liveCandle: TestCandle
  /** Últimos 36 negócios/ticks (do mais antigo ao mais recente). */
  ticks: readonly number[]
  /** Direção do último negócio real (+1 alta, -1 queda, 0 neutro). */
  lastTickDirection: -1 | 0 | 1
  /** Momento em milissegundos do último negócio para acionar o pulso visual. */
  lastTickTime: number
  /** Timestamp do servidor da Binance (ms) do último aggTrade recebido, para ignorar kline atrasado. */
  lastTradeTime?: number
}

/** Geometria compartilhada entre stage-ascii.ts e SPECTRUM_PARTICLE_VERTEX na Lente do Presente (#teste). */
export const TEST_HISTORY_BARS = 18
export const TEST_HISTORY_ROWS = 2
export const TEST_TICK_SAMPLES = 36
export const TEST_SPLIT_U = 0.51
export const TEST_HISTORY_MIN_U = 0.02
export const TEST_HISTORY_MAX_U = 0.475
export const TEST_LIVE_MIN_U = 0.575
export const TEST_LIVE_TRAIL_MAX_U = 0.865
export const TEST_LIVE_CANDLE_U = 0.93
export const TEST_LIVE_MAX_U = 0.985
export const TEST_ORDER_U = 0.72
/** Largura mínima (px CSS) do palco de #teste para exibir o relógio junto do preço sem apertar AGORA. */
export const TEST_COMPACT_WIDTH_PX = 420

/** Tempos da coreografia da Abertura da Lente (#teste): varredura com freio, abertura óptica e re-sweep. */
export const TEST_LENS_SCAN_SECONDS = 1.75
export const TEST_LENS_OPEN_SECONDS = 0.68
export const TEST_LENS_RESWEEP_START_SECONDS = 6.2
export const TEST_LENS_RESWEEP_PERIOD_SECONDS = 8.0
export const TEST_ORDER_FIRST_DELAY_SECONDS = 1.8
export const TEST_ORDER_PERIOD_SECONDS = 6.5
export const TEST_ORDER_DURATION_SECONDS = 2.6

export interface TestLiveCandleNorm {
  openV: number
  closeV: number
  lowV: number
  highV: number
  isUp: boolean
}

export interface TestLensAsciiData {
  historyTexels: Uint8Array
  historyWidth: number
  historyHeight: number
  tickTexels: Uint8Array
  tickWidth: number
  splitU: number
  lastHistoryCloseV: number
  liveCandleNorm: TestLiveCandleNorm
  livePrice: number | null
  liveCloseTime: number
  isLiveConnected: boolean
}

export interface TestLensPlaybackFrame {
  /** Posição normalizada do scanner no histórico [0..1] (com desaceleração easeOutCubic). */
  scanU: number
  /** true enquanto o feixe do scanner atravessa o lado esquerdo. */
  isScanning: boolean
  /** true apenas na primeira passada antes da lente abrir. */
  isFirstScan: boolean
  /** Abertura da lente óptica [0..1] (easeOutExpo); permanece em 1 após abrir. */
  openEase: number
  /** Frente da onda cromática no leque direito [0..1.25]. */
  chromaticFront: number
  /** Segundos desde o travamento do retículo ilustrativo de ordem Demo; -1 fora da janela. */
  orderAge: number
  orderSide: RuleSignalSide
}

/** Estado fechado antes da entrada em #teste: impede flash aberto antes do scanner começar. */
export const IDLE_TEST_PLAYBACK: Readonly<TestLensPlaybackFrame> = {
  scanU: 0,
  isScanning: false,
  isFirstScan: true,
  openEase: 0,
  chromaticFront: 0,
  orderAge: -1,
  orderSide: 'buy',
}

/** "Reduzir movimento": lente aberta de imediato, sem varredura contínua e com retículo estático. */
export const STILL_TEST_PLAYBACK: Readonly<TestLensPlaybackFrame> = {
  scanU: 1,
  isScanning: false,
  isFirstScan: false,
  openEase: 1,
  chromaticFront: 1.25,
  orderAge: 0.9,
  orderSide: 'buy',
}

const TEST_FALLBACK_SEED = 42
const TEST_MINUTE_MS = 60_000
const TEST_FALLBACK_BASE_TIME = 1_700_000_000_000

/**
 * Série determinística ilustrativa usada antes da conexão com a Binance (ou offline): popula a
 * geometria da Lente do Presente imediatamente sem jamais fingir cotação real (isLiveConnected: false).
 */
export function composeFallbackTestMarket(): TestLiveMarketSnapshot {
  const random = createRandom(TEST_FALLBACK_SEED)
  const historyCandles: TestCandle[] = []
  let price = 100
  for (let index = 0; index < TEST_HISTORY_BARS; index++) {
    const open = price
    const drift = Math.sin(index * 0.52) * 0.95 + (index > 12 ? 0.28 : 0.05)
    const close = open + drift + (random() - 0.5) * 1.15
    const high = Math.max(open, close) + 0.3 + random() * 0.75
    const low = Math.min(open, close) - 0.3 - random() * 0.75
    const openTime = TEST_FALLBACK_BASE_TIME + index * TEST_MINUTE_MS
    historyCandles.push({ open, high, low, close, openTime, closeTime: openTime + TEST_MINUTE_MS - 1 })
    price = close
  }

  const liveOpen = price
  const ticks: number[] = []
  let tickPrice = liveOpen
  for (let index = 0; index < TEST_TICK_SAMPLES; index++) {
    tickPrice += Math.sin(index * 0.36) * 0.14 + (random() - 0.47) * 0.24
    ticks.push(tickPrice)
  }
  const liveHigh = Math.max(liveOpen, ...ticks) + 0.14
  const liveLow = Math.min(liveOpen, ...ticks) - 0.14
  const liveOpenTime = TEST_FALLBACK_BASE_TIME + TEST_HISTORY_BARS * TEST_MINUTE_MS
  const liveCandle: TestCandle = {
    open: liveOpen,
    high: liveHigh,
    low: liveLow,
    close: ticks[ticks.length - 1]!,
    openTime: liveOpenTime,
    closeTime: liveOpenTime + TEST_MINUTE_MS - 1,
  }
  return {
    isLiveConnected: false,
    historyCandles,
    liveCandle,
    ticks,
    lastTickDirection: 0,
    lastTickTime: 0,
  }
}

function isValidCandle(candle: TestCandle | undefined): candle is TestCandle {
  return !!candle
    && Number.isFinite(candle.open) && candle.open > 0
    && Number.isFinite(candle.high) && candle.high > 0
    && Number.isFinite(candle.low) && candle.low > 0
    && Number.isFinite(candle.close) && candle.close > 0
}

/**
 * Detecta de 2 a 4 extremos locais espaçados sobre os 18 candles históricos para marcar pontos de
 * verificação ilustrativa do backtest (sem calcular nem exibir qualquer resultado financeiro).
 */
function pickHistoryMarks(candles: readonly TestCandle[]): Map<number, RuleSignalSide> {
  const candidates: { index: number; side: RuleSignalSide; score: number }[] = []
  for (let index = 1; index < candles.length - 1; index++) {
    const prev = candles[index - 1]!.close
    const current = candles[index]!.close
    const next = candles[index + 1]!.close
    if (current >= prev && current > next) {
      candidates.push({ index, side: 'sell', score: (current - prev) + (current - next) })
    }
    else if (current <= prev && current < next) {
      candidates.push({ index, side: 'buy', score: (prev - current) + (next - current) })
    }
  }
  candidates.sort((first, second) => second.score - first.score)

  const selected: { index: number; side: RuleSignalSide }[] = []
  for (const candidate of candidates) {
    if (selected.length >= 4) break
    if (selected.some(item => Math.abs(item.index - candidate.index) < 3)) continue
    selected.push({ index: candidate.index, side: candidate.side })
  }
  if (selected.length < 2) {
    selected.length = 0
    selected.push({ index: 4, side: 'sell' }, { index: 13, side: 'buy' })
  }
  const marks = new Map<number, RuleSignalSide>()
  for (const item of selected) marks.set(item.index, item.side)
  return marks
}

/**
 * Empacota a Lente do Presente (#teste) em duas DataTexture RGBA8 para leitura estritamente O(1):
 * - historyTexels (18×2): candles históricos fechados em escala própria do passado + marcas do backtest;
 * - tickTexels (36×1): curva de ticks ao vivo em micro-escala própria do minuto atual da Binance.
 */
export function composeTestLensAsciiData(snapshot?: TestLiveMarketSnapshot): TestLensAsciiData {
  const fallback = composeFallbackTestMarket()
  const hasValidSnapshot = !!snapshot
    && snapshot.historyCandles.length === TEST_HISTORY_BARS
    && snapshot.historyCandles.every(isValidCandle)
    && isValidCandle(snapshot.liveCandle)
    && snapshot.ticks.length >= 2
    && snapshot.ticks.every(value => Number.isFinite(value) && value > 0)
  const source = hasValidSnapshot ? snapshot : fallback

  // 1. Histórico (18 velas fechadas em escala vertical exclusiva do passado).
  const historyMin = Math.min(...source.historyCandles.map(candle => candle.low))
  const historyMax = Math.max(...source.historyCandles.map(candle => candle.high))
  const historyReference = Math.max(1e-6, Math.abs(source.historyCandles[TEST_HISTORY_BARS - 1]!.close))
  const historySpan = Math.max(historyMax - historyMin, Math.max(historyReference * 0.0005, 1e-4))
  const historyCenter = (historyMin + historyMax) * 0.5
  const historyLowBound = historyCenter - historySpan * 0.5
  const toHistoryV = (value: number) => clamp(0.16 + ((value - historyLowBound) / historySpan) * 0.68, 0.12, 0.88)

  const marks = pickHistoryMarks(source.historyCandles)
  const historyTexels = new Uint8Array(TEST_HISTORY_BARS * TEST_HISTORY_ROWS * 4)

  for (let slot = 0; slot < TEST_HISTORY_BARS; slot++) {
    const candle = source.historyCandles[slot]!
    const rawBodyBottom = toHistoryV(Math.min(candle.open, candle.close))
    const rawBodyTop = toHistoryV(Math.max(candle.open, candle.close))
    const bodyMiddle = (rawBodyBottom + rawBodyTop) * 0.5
    const halfBody = Math.max(0.025, (rawBodyTop - rawBodyBottom) * 0.5)
    const wickBottom = clamp(toHistoryV(candle.low), 0.12, 0.86)
    const wickTop = clamp(toHistoryV(candle.high), wickBottom + 0.04, 0.88)
    const bodyBottom = clamp(bodyMiddle - halfBody, wickBottom, wickTop - 0.02)
    const bodyTop = clamp(bodyMiddle + halfBody, bodyBottom + 0.02, wickTop)

    const row0 = slot * 4
    historyTexels[row0] = toByte(bodyBottom)
    historyTexels[row0 + 1] = toByte(bodyTop)
    historyTexels[row0 + 2] = toByte(wickBottom)
    historyTexels[row0 + 3] = toByte(wickTop)

    const mark = marks.get(slot)
    const row1 = (TEST_HISTORY_BARS + slot) * 4
    historyTexels[row1] = 255
    historyTexels[row1 + 1] = candle.close >= candle.open ? 255 : 0
    historyTexels[row1 + 2] = 0
    historyTexels[row1 + 3] = mark === 'buy' ? 128 : mark === 'sell' ? 255 : 0
  }

  const lastHistoryCloseV = clamp(toHistoryV(source.historyCandles[TEST_HISTORY_BARS - 1]!.close), 0.22, 0.78)

  // 2. Micro-zoom ao vivo (36 ticks + candle atual em escala vertical dedicada).
  const normalizedTicks: number[] = []
  for (let index = 0; index < TEST_TICK_SAMPLES; index++) {
    const samplePosition = (index / (TEST_TICK_SAMPLES - 1)) * (source.ticks.length - 1)
    const lowIndex = Math.floor(samplePosition)
    const highIndex = Math.min(source.ticks.length - 1, lowIndex + 1)
    const fraction = samplePosition - lowIndex
    normalizedTicks.push(source.ticks[lowIndex]! * (1 - fraction) + source.ticks[highIndex]! * fraction)
  }

  const live = source.liveCandle
  const liveRawMin = Math.min(live.low, ...normalizedTicks)
  const liveRawMax = Math.max(live.high, ...normalizedTicks)
  const liveReference = Math.max(1e-6, Math.abs(live.close || live.open))
  // Piso mínimo de amplitude (0,015%) evita divisão por zero em mercado parado e garante deslocamento visível em ticks de $5-$15.
  const liveSpan = Math.max(liveRawMax - liveRawMin, Math.max(liveReference * 0.00015, 1e-4))
  const liveCenter = (liveRawMin + liveRawMax) * 0.5
  const liveLowBound = liveCenter - liveSpan * 0.5
  const toLiveV = (value: number) => clamp(0.18 + ((value - liveLowBound) / liveSpan) * 0.64, 0.14, 0.86)

  const tickNorms = normalizedTicks.map(toLiveV)
  const tickTexels = new Uint8Array(TEST_TICK_SAMPLES * 4)
  for (let index = 0; index < TEST_TICK_SAMPLES; index++) {
    const prev = Math.max(0, index - 1)
    const next = Math.min(TEST_TICK_SAMPLES - 1, index + 1)
    const deltaU = Math.max(1e-4, (next - prev) / (TEST_TICK_SAMPLES - 1))
    const slope = ((tickNorms[next]! - tickNorms[prev]!) / deltaU) * 0.52
    const offset = index * 4
    tickTexels[offset] = toByte(tickNorms[index]!)
    tickTexels[offset + 1] = toByte(0.5 + clamp(slope, -1, 1) * 0.5)
    tickTexels[offset + 2] = normalizedTicks[index]! >= live.open ? 255 : 0
    tickTexels[offset + 3] = 255
  }

  const rawLiveOpen = toLiveV(live.open)
  const rawLiveClose = toLiveV(live.close)
  const liveBodyMiddle = (rawLiveOpen + rawLiveClose) * 0.5
  const liveHalfBody = Math.max(0.024, Math.abs(rawLiveClose - rawLiveOpen) * 0.5)
  const liveLowV = clamp(Math.min(toLiveV(live.low), liveBodyMiddle - liveHalfBody - 0.02), 0.12, 0.82)
  const liveHighV = clamp(Math.max(toLiveV(live.high), liveBodyMiddle + liveHalfBody + 0.02), liveLowV + 0.06, 0.88)

  const liveCandleNorm: TestLiveCandleNorm = {
    openV: clamp(rawLiveOpen, liveLowV, liveHighV),
    closeV: clamp(rawLiveClose, liveLowV, liveHighV),
    lowV: liveLowV,
    highV: liveHighV,
    isUp: live.close >= live.open,
  }

  return {
    historyTexels,
    historyWidth: TEST_HISTORY_BARS,
    historyHeight: TEST_HISTORY_ROWS,
    tickTexels,
    tickWidth: TEST_TICK_SAMPLES,
    splitU: TEST_SPLIT_U,
    lastHistoryCloseV,
    liveCandleNorm,
    livePrice: source.isLiveConnected ? live.close : null,
    liveCloseTime: live.closeTime,
    isLiveConnected: source.isLiveConnected,
  }
}

const easeOutCubic = (value: number) => 1 - (1 - clamp(value, 0, 1)) ** 3
const easeOutExpo = (value: number) => (value >= 1 ? 1 : value <= 0 ? 0 : 1 - 2 ** (-10 * value))

/** Máquina de estados da Abertura da Lente: varredura com freio → abertura óptica → ao vivo contínuo com re-sweep só à esquerda. */
export function getTestLensPlaybackFrame(elapsedSeconds: number): TestLensPlaybackFrame {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  const isFirstScan = elapsed < TEST_LENS_SCAN_SECONDS

  let scanRaw = 1
  let isScanning = false
  if (isFirstScan) {
    scanRaw = elapsed / TEST_LENS_SCAN_SECONDS
    isScanning = true
  }
  else if (elapsed >= TEST_LENS_RESWEEP_START_SECONDS) {
    const resweepPhase = (elapsed - TEST_LENS_RESWEEP_START_SECONDS) % TEST_LENS_RESWEEP_PERIOD_SECONDS
    if (resweepPhase < TEST_LENS_SCAN_SECONDS) {
      scanRaw = resweepPhase / TEST_LENS_SCAN_SECONDS
      isScanning = true
    }
  }

  const scanU = easeOutCubic(scanRaw)
  const openRaw = clamp((elapsed - TEST_LENS_SCAN_SECONDS) / TEST_LENS_OPEN_SECONDS, 0, 1)
  const openEase = easeOutExpo(openRaw)
  const chromaticFront = openEase * 1.25

  const firstOrderStart = TEST_LENS_SCAN_SECONDS + TEST_ORDER_FIRST_DELAY_SECONDS
  let orderAge = -1
  let orderSide: RuleSignalSide = 'buy'
  if (elapsed >= firstOrderStart) {
    const sinceFirstOrder = elapsed - firstOrderStart
    const orderIndex = Math.floor(sinceFirstOrder / TEST_ORDER_PERIOD_SECONDS)
    const phase = sinceFirstOrder - orderIndex * TEST_ORDER_PERIOD_SECONDS
    orderSide = orderIndex % 2 === 0 ? 'buy' : 'sell'
    if (phase < TEST_ORDER_DURATION_SECONDS) orderAge = phase
  }

  return { scanU, isScanning, isFirstScan, openEase, chromaticFront, orderAge, orderSide }
}

const TEST_PRICE_FORMAT = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Formata a cotação real do BTC e a contagem regressiva do candle de 1 min (ou só o preço em palcos estreitos). */
export function formatTestLivePriceLabel(price: number, closeTimeMs: number, nowMs: number, isCompact = false): string {
  const safePrice = Number.isFinite(price) && price > 0 ? price : 0
  const formattedPrice = TEST_PRICE_FORMAT.format(safePrice)
  if (isCompact) return `BTC ${formattedPrice}`
  const remainingSeconds = Number.isFinite(closeTimeMs) && Number.isFinite(nowMs)
    ? clamp(Math.floor((closeTimeMs - nowMs) / 1000), 0, 59)
    : 0
  return `BTC ${formattedPrice} · 00:${String(remainingSeconds).padStart(2, '0')}`
}

/** Altura vertical normalizada do retículo ilustrativo de ordem Demo (mesma fórmula usada no shader). */
export function getTestOrderV(liveCloseV: number, orderSide: RuleSignalSide): number {
  return clamp(orderSide === 'buy' ? liveCloseV - 0.14 : liveCloseV + 0.14, 0.28, 0.72)
}

const TEST_BIAS_SMOOTH_RATE = 4.2

/** Polaridade cromática alvo em [-1..+1] (vermelho ↔ verde) combinando candle vivo e impulso do último tick. */
export function getTestLiveColorTarget(liveCandle: TestLiveCandleNorm, tickFlashSigned: number): number {
  const rawAmplitude = Math.abs(liveCandle.closeV - liveCandle.openV)
  const bodyAmplitude = Number.isFinite(rawAmplitude) ? rawAmplitude : 0
  const bodyWeight = 0.55 + 0.45 * clamp(bodyAmplitude / 0.14, 0, 1)
  const basePolarity = (liveCandle.isUp ? 1 : -1) * bodyWeight
  const safeFlash = Number.isFinite(tickFlashSigned) ? clamp(tickFlashSigned, -1, 1) : 0
  return clamp(basePolarity + safeFlash * 0.75, -1, 1)
}

/** Suaviza a transição de polaridade vermelha/verde entre quadros sem saltos secos. */
export function stepTestLiveBias(
  currentBias: number,
  targetBias: number,
  deltaSeconds: number,
  rate = TEST_BIAS_SMOOTH_RATE,
): number {
  const safeCurrent = Number.isFinite(currentBias) ? clamp(currentBias, -1, 1) : 0
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return safeCurrent
  const safeTarget = Number.isFinite(targetBias) ? clamp(targetBias, -1, 1) : safeCurrent
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : TEST_BIAS_SMOOTH_RATE
  const blend = 1 - Math.exp(-deltaSeconds * safeRate)
  return clamp(safeCurrent + (safeTarget - safeCurrent) * blend, -1, 1)
}

/** Mantém o sinal real da onda de tick (+1 verde / -1 vermelho), usando a direção do candle vivo em tick neutro. */
export function resolveTestTickWaveDirection(tickDirection: -1 | 0 | 1, isLiveUp: boolean): -1 | 1 {
  if (tickDirection > 0) return 1
  if (tickDirection < 0) return -1
  return isLiveUp ? 1 : -1
}

/** Traduz a velocidade do cursor em px CSS (y para baixo) em polaridade verde (+1) ou vermelha (-1). */
export function getTestPointerMood(velocityX: number, velocityY: number, fallbackBias: number): number {
  const safeFallback = Number.isFinite(fallbackBias) ? clamp(fallbackBias, -1, 1) : 0
  if (!Number.isFinite(velocityX) || !Number.isFinite(velocityY)) return safeFallback
  const speed = Math.hypot(velocityX, velocityY)
  if (speed < 12) return safeFallback
  const directed = (-velocityY + velocityX * 0.35) / Math.max(speed, 1)
  const directionalMood = clamp(directed * 1.15, -1, 1)
  const motionWeight = clamp((speed - 12) / 140, 0, 1)
  return clamp(safeFallback + (directionalMood - safeFallback) * motionWeight, -1, 1)
}

export interface TestLensLabelsParams {
  isLiveConnected: boolean
  isReduced: boolean
  isCompact: boolean
  livePrice: number | null
  liveCloseTime: number
  nowMs: number
  tickFlashSigned: number
  openEase: number
  orderAge: number
  orderSide: RuleSignalSide
  liveCloseV: number
  /** Direção do candle atual de 1 min (true = verde, false = vermelho); opcional para manter compatibilidade. */
  isLiveUp?: boolean
}

/**
 * Monta os micro-rótulos ópticos da parada #teste respeitando o orçamento horizontal em 1024×768 e
 * 768 px, o modo "reduzir movimento" (sem prender CONECTANDO) e a proibição de preços inventados.
 */
export function composeTestLensLabels(params: TestLensLabelsParams): StageLabelSpec[] {
  const hasActiveOrder = params.orderAge >= 0 && params.orderAge < TEST_ORDER_DURATION_SECONDS
  const nowTone: StageLabelTone = params.openEase <= 0.2
    ? 'white'
    : hasActiveOrder
      ? (params.orderSide === 'buy' ? 'green' : 'red')
      : params.isLiveUp === undefined
        ? 'accent'
        : params.isLiveUp ? 'green' : 'red'
  const demoTone: StageLabelTone = params.isLiveUp === false ? 'red' : 'green'

  const labels: StageLabelSpec[] = [
    { text: 'BACKTEST', u: 0.01, v: 0.98, tone: 'muted', revealKey: 'history', align: 'left', size: 'primary' },
    { text: 'AGORA', u: TEST_SPLIT_U, v: 0.02, tone: nowTone, revealKey: 'now', align: 'center', size: 'primary' },
  ]

  if (params.isReduced) {
    labels.push({ text: 'DEMO', u: 0.99, v: 0.98, tone: demoTone, revealKey: 'demo', align: 'right', size: 'primary' })
  }
  else {
    const demoTitle = params.isLiveConnected && !params.isCompact ? '• DEMO · AO VIVO' : 'DEMO · AO VIVO'
    labels.push({ text: demoTitle, u: 0.99, v: 0.98, tone: demoTone, revealKey: 'demo', align: 'right', size: 'primary' })

    if (params.isLiveConnected && params.livePrice !== null) {
      const priceTone: StageLabelTone = params.tickFlashSigned > 0.12
        ? 'green'
        : params.tickFlashSigned < -0.12
          ? 'red'
          : params.isLiveUp === true
            ? 'green'
            : params.isLiveUp === false
              ? 'red'
              : 'white'
      labels.push({
        text: formatTestLivePriceLabel(params.livePrice, params.liveCloseTime, params.nowMs, params.isCompact),
        u: 0.99,
        v: 0.02,
        tone: priceTone,
        revealKey: 'demo',
        align: 'right',
        size: 'secondary',
      })
    }
    else {
      labels.push({
        text: params.isCompact ? 'CONECTANDO' : 'CONECTANDO BINANCE',
        u: 0.99,
        v: 0.02,
        tone: 'muted',
        revealKey: 'demo',
        align: 'right',
        size: 'secondary',
      })
    }
  }

  if (hasActiveOrder) {
    const orderV = getTestOrderV(params.liveCloseV, params.orderSide)
    const labelV = params.orderSide === 'buy' ? clamp(orderV - 0.11, 0.16, 0.84) : clamp(orderV + 0.11, 0.16, 0.84)
    labels.push({
      text: params.orderSide === 'buy' ? 'COMPRA · DEMO' : 'VENDA · DEMO',
      u: TEST_ORDER_U,
      v: labelV,
      tone: params.orderSide === 'buy' ? 'green' : 'red',
      revealKey: 'order',
      align: 'center',
      size: 'secondary',
    })
  }

  return labels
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
