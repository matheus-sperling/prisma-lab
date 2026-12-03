import type { Candle } from '#shared/types/lab'

export function mergeMarketCandles(loadHistory: Candle[], live: Iterable<Candle>): Candle[] {
  if (!loadHistory.length) return []

  const firstTime = loadHistory[0]!.openTime
  const candles = new Map(loadHistory.map(candle => [candle.openTime, candle]))
  for (const candle of live) {
    if (candle.openTime < firstTime) continue
    const current = candles.get(candle.openTime)
    // O volume só cresce enquanto o candle está aberto: um retrato mais antigo não substitui um mais novo.
    if (!current || candle.volume >= current.volume) candles.set(candle.openTime, candle)
  }
  return [...candles.values()].sort((a, b) => a.openTime - b.openTime).slice(-1000)
}
