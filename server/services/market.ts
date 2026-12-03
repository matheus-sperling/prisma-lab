import { eq, lt } from 'drizzle-orm'
import { getDatabase } from '../database'
import { marketCache } from '../database/schema'
import { getMarketCandles } from './binance'
import { INTERVAL_MS, type Candle, type Interval } from '../../shared/types/lab'
export async function getHistoricalCandles(symbol: string, interval: Interval, start: number, end: number): Promise<Candle[]> {
  const key = `${symbol}:${interval}:${start}:${end}`
  const [cached] = await getDatabase().select({ candles: marketCache.candles }).from(marketCache).where(eq(marketCache.key, key)).limit(1)
  if (cached) return cached.candles
  const result: Candle[] = []
  let cursor = start
  while (cursor < end) {
    const page = await getMarketCandles(symbol, interval, { startTime: cursor, endTime: end, limit: 1000 })
    if (!page.length) break
    result.push(...page.filter(candle => candle.closeTime <= end))
    const next = page.at(-1)!.openTime + INTERVAL_MS[interval]
    if (next <= cursor) break
    cursor = next
    if (page.length < 1000) break
  }
  await getDatabase().insert(marketCache).values({ key, symbol, candles: result }).onConflictDoNothing()
  return result
}
export async function clearMarketCache() { await getDatabase().delete(marketCache).where(lt(marketCache.createdAt, new Date(Date.now() - 7 * 86400000))) }
