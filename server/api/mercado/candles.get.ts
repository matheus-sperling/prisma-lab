import { createError, defineEventHandler, getQuery } from 'h3'
import { z, inteiroEntre } from '../../../shared/validacao'
import { ehSimboloCarteira } from '../../../shared/dados/carteira'
import { exigirUsuarioLab } from '../../utils/autenticacao'
import { candlesMercado } from '../../servicos/binance'
export default defineEventHandler(async event => {
  await exigirUsuarioLab(event)
  const consulta = z.object({ simbolo: z.string('Informe a moeda.'), intervalo: z.enum(['1h', '4h', '1d'], 'Escolha o intervalo 1h, 4h ou 1d.'), fimEm: z.coerce.number('Horário final inválido.').int('Horário final inválido.').positive('Horário final inválido.').optional(), limite: z.coerce.number('Quantidade de candles inválida.').pipe(inteiroEntre(50, 1000, 'A quantidade de candles')).default(300) }).parse(getQuery(event))
  if (!ehSimboloCarteira(consulta.simbolo)) throw createError({ statusCode: 400, statusMessage: 'Moeda fora da carteira da pesquisa.' })
  return { candles: await candlesMercado(consulta.simbolo, consulta.intervalo, { endTime: consulta.fimEm, limit: consulta.limite }), origem: 'Binance Spot', atualizadoEm: Date.now() }
})
