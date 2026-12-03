import type { Candle } from '../types/lab'
/** Representação canônica em tuplas: não muda quando o JSONB do PostgreSQL reordena as chaves. */
export function composeCanonicalDataset(datasets: Record<string, Candle[]>): string {
  return JSON.stringify(Object.keys(datasets).sort().map(symbol => [symbol, [...datasets[symbol]!].sort((a, b) => a.openTime - b.openTime).map(c => [c.openTime, c.closeTime, c.open, c.high, c.low, c.close, c.volume, c.quoteVolume])]))
}
