import { eq, lt } from 'drizzle-orm'
import { obterBanco } from '../banco'
import { cacheMercado } from '../banco/esquema'
import { candlesMercado } from './binance'
import { INTERVALO_MS, type Candle, type Intervalo } from '../../shared/types/lab'
export async function candlesHistoricos(simbolo: string, intervalo: Intervalo, inicio: number, fim: number): Promise<Candle[]> {
  const chave = `${simbolo}:${intervalo}:${inicio}:${fim}`
  const [emCache] = await obterBanco().select({ candles: cacheMercado.candles }).from(cacheMercado).where(eq(cacheMercado.chave, chave)).limit(1)
  if (emCache) return emCache.candles
  const resultado: Candle[] = []
  let cursor = inicio
  while (cursor < fim) {
    const pagina = await candlesMercado(simbolo, intervalo, { startTime: cursor, endTime: fim, limit: 1000 })
    if (!pagina.length) break
    resultado.push(...pagina.filter(candle => candle.fechadoEm <= fim))
    const proximo = pagina.at(-1)!.abertoEm + INTERVALO_MS[intervalo]
    if (proximo <= cursor) break
    cursor = proximo
    if (pagina.length < 1000) break
  }
  await obterBanco().insert(cacheMercado).values({ chave, simbolo, candles: resultado }).onConflictDoNothing()
  return resultado
}
export async function limparCacheMercado() { await obterBanco().delete(cacheMercado).where(lt(cacheMercado.criadoEm, new Date(Date.now() - 7 * 86400000))) }
