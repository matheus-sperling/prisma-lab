// Funções puras de protocolo e atualização de estado do feed público da Binance (klines de 1 min e
// negócios aggTrade do BTC/USDT) para a Lente do Presente na parada #teste da landing. Sem DOM nem three.js.
import {
  TEST_HISTORY_BARS,
  TEST_TICK_SAMPLES,
  type TestCandle,
  type TestLiveMarketSnapshot,
} from './prism-scene/stage-ascii'

const MINUTE_MS = 60_000

function isPositiveNumber(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

/** Interpreta uma linha do endpoint REST /api/v3/klines da Binance. */
export function parseBinanceKlineRow(raw: unknown): TestCandle | null {
  if (!Array.isArray(raw) || raw.length < 7) return null
  const openTime = Number(raw[0])
  const open = Number(raw[1])
  const high = Number(raw[2])
  const low = Number(raw[3])
  const close = Number(raw[4])
  const closeTime = Number(raw[6])
  if (
    !Number.isFinite(openTime)
    || !Number.isFinite(closeTime)
    || !isPositiveNumber(open)
    || !isPositiveNumber(high)
    || !isPositiveNumber(low)
    || !isPositiveNumber(close)
  ) {
    return null
  }
  return { open, high: Math.max(high, open, close), low: Math.min(low, open, close), close, openTime, closeTime }
}

export interface StreamKlineUpdate {
  candle: TestCandle
  isClosed: boolean
  eventTime?: number
}

/** Interpreta o payload `data` do stream WebSocket `<symbol>@kline_1m` da Binance. */
export function parseBinanceStreamKline(payload: unknown): StreamKlineUpdate | null {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as { e?: unknown; E?: unknown; k?: Record<string, unknown> }
  if (record.e !== 'kline' || !record.k || typeof record.k !== 'object') return null
  const kline = record.k
  const openTime = Number(kline.t)
  const closeTime = Number(kline.T)
  const open = Number(kline.o)
  const high = Number(kline.h)
  const low = Number(kline.l)
  const close = Number(kline.c)
  const eventTime = Number(record.E)
  if (
    !Number.isFinite(openTime)
    || !Number.isFinite(closeTime)
    || !isPositiveNumber(open)
    || !isPositiveNumber(high)
    || !isPositiveNumber(low)
    || !isPositiveNumber(close)
  ) {
    return null
  }
  return {
    candle: { open, high: Math.max(high, open, close), low: Math.min(low, open, close), close, openTime, closeTime },
    isClosed: kline.x === true,
    ...(Number.isFinite(eventTime) ? { eventTime } : {}),
  }
}

export interface StreamTradeUpdate {
  price: number
  tradeTime: number
}

/** Interpreta o payload `data` do stream WebSocket `<symbol>@aggTrade` da Binance. */
export function parseBinanceAggTrade(payload: unknown): StreamTradeUpdate | null {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as { e?: unknown; p?: unknown; T?: unknown }
  if (record.e !== 'aggTrade') return null
  const price = Number(record.p)
  const tradeTime = Number(record.T)
  if (!isPositiveNumber(price) || !Number.isFinite(tradeTime)) return null
  return { price, tradeTime }
}

/**
 * Monta uma curva inicial de ticks dentro do intervalo real [low, high] do candle atual quando
 * /api/v3/aggTrades falhou ou ainda não retornou negócios suficientes.
 */
export function composeInitialTicksFromCandle(candle: TestCandle, count = TEST_TICK_SAMPLES): number[] {
  const safeCount = Math.max(2, Math.floor(count))
  const firstAnchor = candle.close >= candle.open ? candle.low : candle.high
  const secondAnchor = candle.close >= candle.open ? candle.high : candle.low
  const anchors = [candle.open, firstAnchor, secondAnchor, candle.close]
  const ticks: number[] = []
  for (let index = 0; index < safeCount; index++) {
    const progress = index / (safeCount - 1)
    const segmentPosition = progress * (anchors.length - 1)
    const segmentIndex = Math.min(anchors.length - 2, Math.floor(segmentPosition))
    const local = segmentPosition - segmentIndex
    const eased = local * local * (3 - 2 * local)
    const value = anchors[segmentIndex]! * (1 - eased) + anchors[segmentIndex + 1]! * eased
    ticks.push(Math.min(candle.high, Math.max(candle.low, value)))
  }
  ticks[0] = candle.open
  ticks[safeCount - 1] = candle.close
  return ticks
}

/** Constrói o snapshot inicial conectado ao vivo a partir das respostas REST de klines e aggTrades. */
export function composeSeededTestMarket(
  rawKlines: unknown,
  rawAggTrades: unknown,
  nowMs = Date.now(),
): TestLiveMarketSnapshot | null {
  if (!Array.isArray(rawKlines) || rawKlines.length < TEST_HISTORY_BARS + 1) return null
  const parsed = rawKlines.map(parseBinanceKlineRow).filter((item): item is TestCandle => item !== null)
  if (parsed.length < TEST_HISTORY_BARS + 1) return null

  const recent = parsed.slice(-(TEST_HISTORY_BARS + 1))
  const historyCandles = recent.slice(0, TEST_HISTORY_BARS)
  const baseLiveCandle = recent[TEST_HISTORY_BARS]!

  const tradeItems = Array.isArray(rawAggTrades)
    ? rawAggTrades
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const record = item as { p?: unknown; T?: unknown }
          const price = Number(record.p)
          const tradeTime = Number(record.T)
          return isPositiveNumber(price) ? { price, tradeTime: Number.isFinite(tradeTime) ? tradeTime : 0 } : null
        })
        .filter((item): item is { price: number; tradeTime: number } => item !== null)
    : []

  let ticks: number[]
  let liveCandle: TestCandle = baseLiveCandle
  let lastTickDirection: -1 | 0 | 1 = 0
  let lastTradeTime = 0

  if (tradeItems.length >= 2) {
    const tail = tradeItems.slice(-TEST_TICK_SAMPLES)
    const tailPrices = tail.map(item => item.price)
    const padCount = Math.max(0, TEST_TICK_SAMPLES - tailPrices.length)
    ticks = [...Array.from({ length: padCount }, () => tailPrices[0]!), ...tailPrices]
    const latestPrice = ticks[ticks.length - 1]!
    const previousPrice = ticks[ticks.length - 2]!
    lastTickDirection = latestPrice > previousPrice ? 1 : latestPrice < previousPrice ? -1 : 0
    lastTradeTime = tail[tail.length - 1]!.tradeTime
    liveCandle = {
      ...baseLiveCandle,
      close: latestPrice,
      high: Math.max(baseLiveCandle.high, latestPrice),
      low: Math.min(baseLiveCandle.low, latestPrice),
    }
  }
  else {
    ticks = composeInitialTicksFromCandle(baseLiveCandle, TEST_TICK_SAMPLES)
  }

  return {
    isLiveConnected: true,
    historyCandles,
    liveCandle,
    ticks,
    lastTickDirection,
    lastTickTime: nowMs,
    lastTradeTime,
  }
}

/** Marca o snapshot como desconectado ao pausar ou perder o WebSocket, evitando preço congelado como ao vivo. */
export function markTestMarketDisconnected(current: TestLiveMarketSnapshot): TestLiveMarketSnapshot {
  if (!current.isLiveConnected && current.lastTickDirection === 0) return current
  return {
    ...current,
    isLiveConnected: false,
    lastTickDirection: 0,
  }
}

/** Aplica uma atualização do stream `kline_1m`, promovendo o candle fechado ao histórico na virada do minuto. */
export function applyLiveKlineUpdate(
  current: TestLiveMarketSnapshot,
  update: StreamKlineUpdate,
  nowMs = Date.now(),
): TestLiveMarketSnapshot {
  if (update.candle.openTime < current.liveCandle.openTime) return current

  if (update.isClosed) {
    const nextHistory = [...current.historyCandles.slice(1), update.candle]
    const nextOpenTime = update.candle.closeTime + 1
    const nextLiveCandle: TestCandle = {
      open: update.candle.close,
      high: update.candle.close,
      low: update.candle.close,
      close: update.candle.close,
      openTime: nextOpenTime,
      closeTime: nextOpenTime + MINUTE_MS - 1,
    }
    return {
      ...current,
      isLiveConnected: true,
      historyCandles: nextHistory,
      liveCandle: nextLiveCandle,
      lastTickTime: nowMs,
    }
  }

  if (update.candle.openTime > current.liveCandle.openTime) {
    const nextHistory = [...current.historyCandles.slice(1), current.liveCandle]
    return {
      ...current,
      isLiveConnected: true,
      historyCandles: nextHistory,
      liveCandle: update.candle,
      lastTickTime: nowMs,
    }
  }

  // No mesmo minuto, o stream kline_1m pode chegar ~200 ms atrás do último aggTrade: preserva o preço
  // mais novo e une máxima/mínima para não descolar a mira * da curva de ticks.
  const isStaleComparedToTrade = update.eventTime !== undefined
    && current.lastTradeTime !== undefined
    && update.eventTime < current.lastTradeTime
  const mergedClose = isStaleComparedToTrade ? current.liveCandle.close : update.candle.close
  const mergedHigh = Math.max(current.liveCandle.high, update.candle.high, mergedClose)
  const mergedLow = Math.min(current.liveCandle.low, update.candle.low, mergedClose)

  return {
    ...current,
    isLiveConnected: true,
    liveCandle: {
      ...update.candle,
      close: mergedClose,
      high: mergedHigh,
      low: mergedLow,
    },
  }
}

/** Aplica um negócio real de `aggTrade`, avançando a janela de 36 ticks e atualizando o candle atual. */
export function applyLiveTradeUpdate(
  current: TestLiveMarketSnapshot,
  trade: StreamTradeUpdate,
  nowMs = Date.now(),
): TestLiveMarketSnapshot {
  const previousClose = current.liveCandle.close
  const direction: -1 | 0 | 1 = trade.price > previousClose ? 1 : trade.price < previousClose ? -1 : 0
  const nextTicks = current.ticks.length >= TEST_TICK_SAMPLES
    ? [...current.ticks.slice(current.ticks.length - TEST_TICK_SAMPLES + 1), trade.price]
    : [...current.ticks, trade.price]
  return {
    ...current,
    isLiveConnected: true,
    ticks: nextTicks,
    liveCandle: {
      ...current.liveCandle,
      close: trade.price,
      high: Math.max(current.liveCandle.high, trade.price),
      low: Math.min(current.liveCandle.low, trade.price),
    },
    lastTickDirection: direction,
    lastTickTime: nowMs,
    lastTradeTime: Math.max(current.lastTradeTime ?? 0, trade.tradeTime),
  }
}
