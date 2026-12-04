// Mensagens da transmissão da Binance acumuladas fora da reatividade do Vue. São dezenas por
// segundo (uma cotação por moeda, mais candle e livro de ofertas do par em foco); aplicadas uma a
// uma, cada uma redesenhava as tabelas que dependem das cotações. O lote guarda só o último valor
// de cada coisa e é aplicado de uma vez.
import type { Candle, Interval, MarketTicker } from '#shared/types/lab'

const MAX_CANDLES = 1000

export interface MarketBatch {
  tickers: Record<string, MarketTicker>
  book: { bid: number; ask: number } | null
  /** Candles do par em foco, na ordem em que chegaram. */
  candles: Candle[]
  lastMessageAt: number
}

export interface MarketBatchContext {
  symbol: string
  interval: Interval
  isTracked: (symbol: string) => boolean
}

/** Campos usados das mensagens da Binance (miniTicker, bookTicker e kline). */
export interface MarketMessage {
  e?: string; s?: string; c?: string; o?: string; h?: string; l?: string; v?: string; q?: string; b?: string; a?: string
  k?: Record<string, unknown> & { i?: string }
}

export function composeMarketBatch(): MarketBatch {
  return { tickers: {}, book: null, candles: [], lastMessageAt: 0 }
}

export function hasMarketBatch(batch: MarketBatch): boolean {
  return batch.lastMessageAt > 0
}

/** Converte a mensagem de candle da Binance; devolve null se algum número for inválido. */
export function composeLiveCandle(kline: Record<string, unknown>): Candle | null {
  const candle: Candle = { openTime: Number(kline.t), closeTime: Number(kline.T), open: Number(kline.o), high: Number(kline.h), low: Number(kline.l), close: Number(kline.c), volume: Number(kline.v), quoteVolume: Number(kline.q) }
  return Object.values(candle).every(Number.isFinite) ? candle : null
}

/**
 * Soma uma mensagem ao lote. Nomes dos fluxos e campos seguem o protocolo da Binance. Devolve o
 * candle recebido do par em foco (ou null), para quem precisa dele na hora.
 */
export function addMarketMessage(batch: MarketBatch, data: MarketMessage, context: MarketBatchContext, receivedAt: number): Candle | null {
  batch.lastMessageAt = receivedAt
  if (data.e === '24hrMiniTicker' && data.s && context.isTracked(data.s)) {
    const price = Number(data.c), open = Number(data.o)
    batch.tickers[data.s] = { symbol: data.s, price, changePercent: open ? (price / open - 1) * 100 : 0, high: Number(data.h), low: Number(data.l), volume: Number(data.v), quoteVolume: Number(data.q) }
  }
  if (data.s === context.symbol && data.b !== undefined && data.a !== undefined) batch.book = { bid: Number(data.b), ask: Number(data.a) }
  if (data.e === 'kline' && data.k && data.s === context.symbol && data.k.i === context.interval) {
    const candle = composeLiveCandle(data.k)
    if (candle) batch.candles.push(candle)
    return candle
  }
  return null
}

/**
 * Aplica os candles ao vivo ao histórico: o candle aberto é atualizado (o volume só cresce enquanto
 * ele está aberto) e o candle seguinte entra no fim. Sem mudança, devolve a mesma lista.
 */
export function applyCandleUpdates(rows: Candle[], updates: Iterable<Candle>): Candle[] {
  let next = rows
  for (const candle of updates) {
    const last = next.at(-1)
    // O gráfico fica vazio até a primeira busca do histórico dar certo.
    if (!last) return next
    if (last.openTime === candle.openTime && candle.volume >= last.volume) next = [...next.slice(0, -1), candle]
    else if (candle.openTime > last.openTime) next = [...next.slice(-(MAX_CANDLES - 1)), candle]
  }
  return next
}
