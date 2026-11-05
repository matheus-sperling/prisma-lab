import { defineEventHandler } from 'h3'
import { requireLabUser } from '../../utils/auth'
import { marketTickers } from '../../services/binance'
let cache: { at: number; data: Awaited<ReturnType<typeof marketTickers>> } | undefined
export default defineEventHandler(async event => {
  await requireLabUser(event)
  if (!cache || Date.now() - cache.at > 30000) cache = { at: Date.now(), data: await marketTickers() }
  return { tickers: cache.data, updatedAt: cache.at }
})
