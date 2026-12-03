import { defineEventHandler } from 'h3'
import { requireLabUser } from '../../utils/auth'
import { getMarketTickers } from '../../services/binance'
let cached: { at: number; data: Awaited<ReturnType<typeof getMarketTickers>> } | undefined
export default defineEventHandler(async event => {
  await requireLabUser(event)
  if (!cached || Date.now() - cached.at > 30000) cached = { at: Date.now(), data: await getMarketTickers() }
  return { tickers: cached.data, updatedAt: cached.at }
})
