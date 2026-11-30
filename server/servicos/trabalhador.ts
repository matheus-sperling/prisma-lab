import { createHash, randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm'
import { obterBanco } from '../banco'
import { registroAuditoria, backtests, experimentos, ordens, posicoes, configuracoes, sinais, instantaneos, versoesEstrategia } from '../banco/esquema'
import { SIMBOLOS_CARTEIRA } from '../../shared/dados/carteira'
import { INTERVALO_MS, type Candle } from '../../shared/types/lab'
import { compilarEstrategia, periodosAquecimento } from '../../shared/motor/indicadores'
import { executarBacktest } from '../../shared/motor/backtest'
import { conjuntoCanonico } from '../../shared/motor/hash-dados'
import { candlesMercado, cotacoesMercado, simbolosCorretora } from './binance'
import { candlesHistoricos, limparCacheMercado } from './mercado'
import { criarIntencao, credenciaisDemoProntas, ambientePermiteEnvio, registrarEvento, SITUACOES_PENDENTES, reconciliarPendentes, reconciliarCarteira } from './corretora'
import { comConcessao } from './concessao'

async function processarBacktest(prazo: number) {
  const db = obterBanco()
  const [teste] = await db.select().from(backtests).where(inArray(backtests.status, ['na_fila', 'executando'])).orderBy(asc(backtests.criadoEm)).limit(1)
  if (!teste) return
  await db.update(backtests).set({ status: 'executando', erro: null }).where(eq(backtests.id, teste.id))
  try {
    const dados: Record<string, Candle[]> = {}
    const inicio = teste.opcoes.inicio - periodosAquecimento(teste.definicao) * INTERVALO_MS[teste.definicao.intervalo]
    for (let i = 0; i < SIMBOLOS_CARTEIRA.length; i++) {
      if (Date.now() > prazo - 20000) return // As páginas em cache e o registro de progresso deixam a próxima rodada continuar daqui.
      const simbolo = SIMBOLOS_CARTEIRA[i]!
      dados[simbolo] = await candlesHistoricos(simbolo, teste.definicao.intervalo, inicio, teste.opcoes.fim)
      await db.update(backtests).set({ progresso: Math.round((i + 1) / SIMBOLOS_CARTEIRA.length * 90) }).where(eq(backtests.id, teste.id))
    }
    const resultado = executarBacktest(teste.definicao, teste.opcoes, dados)
    resultado.hashDados = createHash('sha256').update(conjuntoCanonico(dados)).digest('hex')
    await db.update(backtests).set({ status: 'concluido', progresso: 100, resultado, concluidoEm: new Date() }).where(eq(backtests.id, teste.id))
    await registrarEvento('backtest', `Backtest concluído: ${teste.definicao.nome}, ${teste.definicao.intervalo}.`)
  } catch (erro) {
    await db.update(backtests).set({ status: 'falhou', erro: erro instanceof Error ? erro.message.slice(0, 600) : 'Falha ao processar o teste.' }).where(eq(backtests.id, teste.id))
  }
}
export async function executarTrabalhador() {
  return comConcessao('execucao', async () => {
    const db = obterBanco(), prazo = Date.now() + 235000
    let erroTrabalhador: string | null = null
    try {
      if (credenciaisDemoProntas()) await reconciliarPendentes()
      const ativos = await db.select({ experimento: experimentos, versao: versoesEstrategia }).from(experimentos).innerJoin(versoesEstrategia, eq(experimentos.idVersaoEstrategia, versoesEstrategia.id)).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando']))
      if (ativos.length && credenciaisDemoProntas()) {
        await reconciliarCarteira()
        const [configuracao] = await db.select().from(configuracoes).where(eq(configuracoes.id, 'principal'))
        const cotacoes = await cotacoesMercado(), precos = new Map(cotacoes.map(cotacao => [cotacao.simbolo, cotacao.preco]))
        const permitido = ambientePermiteEnvio() && !!configuracao?.envioHabilitado
        const candlesPorChave = new Map<string, Promise<Candle[]>>()
        const corretora = await simbolosCorretora()
        for (const { experimento, versao } of ativos) {
          const saldos = await db.select().from(posicoes).where(eq(posicoes.idExperimento, experimento.id))
          for (const saldo of saldos) {
            if (Date.now() > prazo - 20000) break
            const preco = precos.get(saldo.simbolo) ?? Number(saldo.precoMarcacao)
            if (preco > 0) await db.update(posicoes).set({ precoMarcacao: String(preco) }).where(and(eq(posicoes.idExperimento, experimento.id), eq(posicoes.simbolo, saldo.simbolo)))
            if (!permitido) continue
            try {
              if (experimento.status === 'encerrando') {
                const dadosPar = corretora.find(item => item.symbol === saldo.simbolo)
                const minimo = Math.max(0, ...(dadosPar?.filters.filter(filtro => ['NOTIONAL', 'MIN_NOTIONAL'].includes(filtro.filterType)).map(filtro => Number(filtro.minNotional ?? 0)) ?? []))
                if (new Decimal(saldo.quantidade).mul(preco).gte(Math.max(minimo, 0.01))) await criarIntencao({ idExperimento: experimento.id, simbolo: saldo.simbolo, lado: 'SELL', preco, chaveDeduplicacao: `encerramento:${experimento.id}:${saldo.simbolo}:${saldo.quantidade}`, motivo: 'Encerramento solicitado no laboratório.', origem: 'ENCERRAMENTO' })
                continue
              }
              const chave = `${saldo.simbolo}:${versao.definicao.intervalo}`
              if (!candlesPorChave.has(chave)) candlesPorChave.set(chave, candlesMercado(saldo.simbolo, versao.definicao.intervalo, { limit: Math.min(1000, periodosAquecimento(versao.definicao) + 5) }))
              const candles = (await candlesPorChave.get(chave)!).filter(candle => candle.fechadoEm < Date.now())
              const ultimo = candles.at(-1)
              if (!ultimo || ultimo.fechadoEm <= saldo.ultimoCandleEm) continue
              const avaliacao = compilarEstrategia(candles, versao.definicao)(candles.length - 1, new Decimal(saldo.quantidade).gt(0))
              const atrasado = Date.now() - ultimo.fechadoEm > 15 * 60000
              const decisao = atrasado || (experimento.status === 'pausado' && avaliacao.decisao === 'BUY') ? 'MANTER' : avaliacao.decisao
              const motivo = atrasado ? 'Vela fora da janela de 15 minutos. Sinal registrado sem abrir uma operação atrasada.' : avaliacao.motivo
              await db.insert(sinais).values({ id: randomUUID(), idExperimento: experimento.id, simbolo: saldo.simbolo, candleEm: ultimo.fechadoEm, decisao, motivo, valores: avaliacao.valores }).onConflictDoNothing()
              if (decisao !== 'MANTER') await criarIntencao({ idExperimento: experimento.id, simbolo: saldo.simbolo, lado: decisao, preco, chaveDeduplicacao: `${experimento.id}:${saldo.simbolo}:${ultimo.fechadoEm}:${decisao}`, motivo })
              await db.update(posicoes).set({ ultimoCandleEm: ultimo.fechadoEm }).where(and(eq(posicoes.idExperimento, experimento.id), eq(posicoes.simbolo, saldo.simbolo)))
            } catch (erro) {
              const motivo = erro instanceof Error ? erro.message : 'Falha ao avaliar a moeda.'
              await registrarEvento('execucao', `${experimento.nome} / ${saldo.simbolo}: ${motivo}`, 'aviso')
              erroTrabalhador = motivo
            }
          }
          await db.update(experimentos).set({ processadoEm: new Date() }).where(eq(experimentos.id, experimento.id))
          if (experimento.status === 'encerrando') {
            const restantes = await db.select().from(posicoes).where(eq(posicoes.idExperimento, experimento.id))
            const pendentes = await db.select({ id: ordens.id }).from(ordens).where(and(eq(ordens.idExperimento, experimento.id), inArray(ordens.status, SITUACOES_PENDENTES)))
            const negociavel = restantes.some(saldo => { const dadosPar = corretora.find(item => item.symbol === saldo.simbolo); const minimo = Math.max(0.01, ...(dadosPar?.filters.map(filtro => Number(filtro.minNotional ?? 0)) ?? [])); return new Decimal(saldo.quantidade).mul(precos.get(saldo.simbolo) ?? 0).gte(minimo) })
            if (!negociavel && !pendentes.length) await db.update(experimentos).set({ status: 'encerrado', encerradoEm: new Date(), motivo: restantes.some(saldo => new Decimal(saldo.quantidade).gt(0)) ? 'Encerrado com resíduos abaixo do valor mínimo de negociação.' : 'Todas as posições foram encerradas.' }).where(eq(experimentos.id, experimento.id))
          }
          const [resumo] = await db.select({ caixa: sql<string>`sum(${posicoes.caixa})`, patrimonio: sql<string>`sum(${posicoes.caixa}+${posicoes.quantidade}*${posicoes.precoMarcacao})`, resultadoRealizado: sql<string>`sum(${posicoes.resultadoRealizado})` }).from(posicoes).where(eq(posicoes.idExperimento, experimento.id))
          if (resumo?.patrimonio) await db.insert(instantaneos).values({ idExperimento: experimento.id, tempo: Math.floor(Date.now() / 900000) * 900000, ...resumo }).onConflictDoNothing()
        }
      }
    } catch (erro) { erroTrabalhador = erro instanceof Error ? erro.message.slice(0, 600) : 'Falha no processamento demo.' }
    if (Date.now() < prazo - 20000) await processarBacktest(prazo)
    await db.update(configuracoes).set({ trabalhadorEm: new Date(), erroTrabalhador }).where(eq(configuracoes.id, 'principal'))
    await db.delete(sinais).where(and(lt(sinais.criadoEm, new Date(Date.now() - 30 * 86400000)), eq(sinais.decisao, 'MANTER')))
    await db.delete(registroAuditoria).where(lt(registroAuditoria.criadoEm, new Date(Date.now() - 30 * 86400000)))
    await limparCacheMercado()
    return { ok: !erroTrabalhador, erro: erroTrabalhador }
  })
}
