import { defineEventHandler } from 'h3'
import { exigirUsuarioLab } from '../../utils/autenticacao'
import { cotacoesMercado } from '../../servicos/binance'
let emCache: { em: number; dados: Awaited<ReturnType<typeof cotacoesMercado>> } | undefined
export default defineEventHandler(async event => {
  await exigirUsuarioLab(event)
  if (!emCache || Date.now() - emCache.em > 30000) emCache = { em: Date.now(), dados: await cotacoesMercado() }
  return { cotacoes: emCache.dados, atualizadoEm: emCache.em }
})
