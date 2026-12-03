import { createError, defineEventHandler, getQuery } from 'h3'
import { z, integerBetween } from '../../../shared/validation'
import { isPortfolioSymbol } from '../../../shared/data/portfolio'
import { requireLabUser } from '../../utils/auth'
import { getMarketCandles } from '../../services/binance'
export default defineEventHandler(async event => {
  await requireLabUser(event)
  const query = z.object({ symbol: z.string('Informe a moeda.'), interval: z.enum(['1h', '4h', '1d'], 'Escolha o intervalo 1h, 4h ou 1d.'), endTime: z.coerce.number('Horário final inválido.').int('Horário final inválido.').positive('Horário final inválido.').optional(), limit: z.coerce.number('Quantidade de candles inválida.').pipe(integerBetween(50, 1000, 'A quantidade de candles')).default(300) }).parse(getQuery(event))
  if (!isPortfolioSymbol(query.symbol)) throw createError({ statusCode: 400, statusMessage: 'Moeda fora da carteira da pesquisa.' })
  return { candles: await getMarketCandles(query.symbol, query.interval, { endTime: query.endTime, limit: query.limit }), source: 'Binance Spot', updatedAt: Date.now() }
})
