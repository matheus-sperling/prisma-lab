import type { Candle } from '#shared/types/lab'

export function mergeMarketCandles(history: Candle[], live: Iterable<Candle>): Candle[] {
  if (!history.length) return []

  const firstTime = history[0]!.openTime
  const candles = new Map(history.map(candle => [candle.openTime, candle]))
  for (const candle of live) {
    if (candle.openTime < firstTime) continue
    const current = candles.get(candle.openTime)
    // Volume accumulates during an open candle, so an older snapshot cannot replace a newer update.
    if (!current || candle.volume >= current.volume) candles.set(candle.openTime, candle)
  }
  return [...candles.values()].sort((a, b) => a.openTime - b.openTime).slice(-1000)
}
