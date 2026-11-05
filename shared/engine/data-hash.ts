import type { Candle } from '../types/lab'
/** Canonical tuple representation survives PostgreSQL JSONB key reordering. */
export function canonicalDataset(datasets: Record<string, Candle[]>): string {
  return JSON.stringify(Object.keys(datasets).sort().map(symbol => [symbol, [...datasets[symbol]!].sort((a, b) => a.openTime - b.openTime).map(c => [c.openTime, c.closeTime, c.open, c.high, c.low, c.close, c.volume, c.quoteVolume])]))
}
