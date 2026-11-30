import { createError, defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import { ehSimboloCarteira } from '../../../shared/dados/carteira'
import { exigirUsuarioLab } from '../../utils/autenticacao'
import { candlesMercado } from '../../servicos/binance'
export default defineEventHandler(async event => {
  await exigirUsuarioLab(event)
  const consulta = z.object({ simbolo: z.string(), intervalo: z.enum(['1h', '4h', '1d']), fimEm: z.coerce.number().int().positive().optional(), limite: z.coerce.number().int().min(50).max(1000).default(300) }).parse(getQuery(event))
  if (!ehSimboloCarteira(consulta.simbolo)) throw createError({ statusCode: 400, statusMessage: 'Moeda fora da carteira da pesquisa.' })
  return { candles: await candlesMercado(consulta.simbolo, consulta.intervalo, { endTime: consulta.fimEm, limit: consulta.limite }), origem: 'Binance Spot', atualizadoEm: Date.now() }
})
