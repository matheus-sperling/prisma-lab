import { createError, defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import { isPortfolioSymbol } from '../../../shared/data/portfolio'
import { requireLabUser } from '../../utils/auth'
import { marketCandles } from '../../services/binance'
export default defineEventHandler(async event => {
  await requireLabUser(event)
  const query = z.object({ symbol: z.string(), interval: z.enum(['1h', '4h', '1d']), endTime: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(50).max(1000).default(300) }).parse(getQuery(event))
  if (!isPortfolioSymbol(query.symbol)) throw createError({ statusCode: 400, statusMessage: 'Moeda fora da carteira da pesquisa.' })
  return { candles: await marketCandles(query.symbol, query.interval, { endTime: query.endTime, limit: query.limit }), source: 'BINANCE_SPOT', updatedAt: Date.now() }
})
