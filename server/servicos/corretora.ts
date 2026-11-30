import { randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { obterBanco } from '../banco'
import { registroAuditoria, experimentos, execucoes, ordens, posicoes, configuracoes } from '../banco/esquema'
import { contabilizarExecucao, gerarIdOrdemCliente, arredondarPasso } from '../../shared/motor/execucao'
import { SIMBOLOS_CARTEIRA } from '../../shared/dados/carteira'
import { gerarHashToken } from '../utils/segredos'
import { ErroBinance, contaDemo, simbolosCorretora, negociacoesDaOrdem, enviarOrdem, consultarOrdem, type SimboloCorretora } from './binance'

// CRIADA, ENVIANDO e INCERTA são situações do laboratório; NEW, PARTIALLY_FILLED e PENDING_NEW vêm da Binance.
export const SITUACOES_PENDENTES = ['CRIADA', 'ENVIANDO', 'NEW', 'PARTIALLY_FILLED', 'INCERTA', 'PENDING_NEW']
export async function registrarEvento(tipo: string, mensagem: string, nivel: 'info' | 'aviso' = 'info') { await obterBanco().insert(registroAuditoria).values({ id: randomUUID(), tipo, mensagem: mensagem.slice(0, 800), nivel }) }
export function credenciaisDemoProntas() { return !!(process.env.BINANCE_DEMO_API_KEY && process.env.BINANCE_DEMO_API_SECRET) }
export function ambientePermiteEnvio() { return process.env.ALLOW_DEMO_TRADING === 'true' && process.env.VERCEL_ENV !== 'preview' }
export async function garantirEnvioHabilitado() {
  if (!ambientePermiteEnvio()) throw new Error('Envio demo desabilitado neste ambiente. Configure ALLOW_DEMO_TRADING=true após conectar a conta demo.')
  const [configuracao] = await obterBanco().select().from(configuracoes).where(eq(configuracoes.id, 'principal'))
  if (!configuracao?.envioHabilitado) throw new Error('O envio de ordens está pausado no controle geral.')
}
export async function verificarConta() {
  const db = obterBanco(), conta = await contaDemo()
  if (!conta.canTrade) throw new Error('Esta chave demo não possui permissão para operar Spot.')
  const impressao = gerarHashToken(process.env.BINANCE_DEMO_API_KEY!)
  const [configuracao] = await db.select().from(configuracoes).where(eq(configuracoes.id, 'principal'))
  if (configuracao?.impressaoConta && configuracao.impressaoConta !== impressao) {
    const ativos = await db.select({ id: experimentos.id }).from(experimentos).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado'])).limit(1)
    if (ativos.length) throw new Error('A chave foi alterada com experimentos abertos. Reconecte a conta demo original antes de continuar.')
  }
  await db.update(configuracoes).set({ impressaoConta: impressao }).where(eq(configuracoes.id, 'principal'))
  return conta
}
export async function reconciliarCarteira() {
  const db = obterBanco(), conta = await verificarConta()
  const emCarteira = await db.select({ simbolo: posicoes.simbolo, quantidade: sql<string>`sum(${posicoes.quantidade})` }).from(posicoes).innerJoin(experimentos, eq(experimentos.id, posicoes.idExperimento)).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado'])).groupBy(posicoes.simbolo)
  const saldos = new Map(conta.balances.map(item => [item.asset, new Decimal(item.free).plus(item.locked)]))
  const faltas = emCarteira.filter(item => new Decimal(item.quantidade).gt((saldos.get(item.simbolo.replace(/USDT$/, '')) ?? new Decimal(0)).plus('0.000000000001'))).map(item => item.simbolo)
  const [reservado] = await db.select({ caixa: sql<string>`coalesce(sum(${posicoes.caixa}),0)` }).from(posicoes).innerJoin(experimentos, eq(experimentos.id, posicoes.idExperimento)).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado']))
  if (new Decimal(reservado?.caixa ?? 0).gt((saldos.get('USDT') ?? new Decimal(0)).plus('0.000001'))) faltas.push('USDT')
  if (faltas.length) {
    const motivo = `Saldo da conta diverge do livro dos experimentos: ${faltas.join(', ')}. Verifique operações externas ou taxas em outro ativo.`
    await db.update(configuracoes).set({ envioHabilitado: false, erroTrabalhador: motivo }).where(eq(configuracoes.id, 'principal'))
    throw new Error(motivo)
  }
  return { conta, caixaReservado: reservado?.caixa ?? '0' }
}
export async function reconciliarIntencao(idIntencao: string) {
  const db = obterBanco(), [intencao] = await db.select().from(ordens).where(eq(ordens.id, idIntencao))
  if (!intencao) return
  let ordem
  try { ordem = await consultarOrdem(intencao.simbolo, intencao.idOrdemCliente) }
  catch (erro) {
    if (erro instanceof ErroBinance && erro.codigo === -2013) {
      if (intencao.status !== 'CRIADA') await db.update(ordens).set({ status: 'INCERTA', ultimoErro: 'A ordem ainda não foi encontrada. O sistema não reenviará uma ordem com resultado incerto.', atualizadoEm: new Date() }).where(eq(ordens.id, idIntencao))
      return
    }
    throw erro
  }
  if (new Decimal(ordem.executedQty).gt(0)) {
    const negociacoes = await negociacoesDaOrdem(intencao.simbolo, String(ordem.orderId))
    for (const negociacao of negociacoes) {
      if (String(negociacao.orderId) !== String(ordem.orderId)) continue
      const idExecucao = `${intencao.simbolo}:${negociacao.id}`
      await db.transaction(async tx => {
        await tx.execute(sql`SELECT simbolo FROM posicoes WHERE id_experimento=${intencao.idExperimento} AND simbolo=${intencao.simbolo} FOR UPDATE`)
        const [anterior] = await tx.select({ id: execucoes.id }).from(execucoes).where(eq(execucoes.id, idExecucao))
        if (anterior) return
        const [saldo] = await tx.select().from(posicoes).where(and(eq(posicoes.idExperimento, intencao.idExperimento), eq(posicoes.simbolo, intencao.simbolo)))
        if (!saldo) throw new Error('Reserva do experimento não encontrada.')
        const proximo = contabilizarExecucao(saldo, { lado: intencao.lado, preco: negociacao.price, quantidade: negociacao.qty, comissao: negociacao.commission, ativoComissao: negociacao.commissionAsset, ativoBase: intencao.simbolo.replace(/USDT$/, '') })
        const resultado = intencao.lado === 'SELL' ? new Decimal(proximo.resultadoRealizado).minus(saldo.resultadoRealizado).toFixed(18) : null
        await tx.insert(execucoes).values({ id: idExecucao, idOrdem: idIntencao, simbolo: intencao.simbolo, lado: intencao.lado, tempo: negociacao.time, preco: negociacao.price, quantidade: negociacao.qty, valor: negociacao.quoteQty, comissao: negociacao.commission, ativoComissao: negociacao.commissionAsset, resultado })
        await tx.update(posicoes).set(proximo).where(and(eq(posicoes.idExperimento, intencao.idExperimento), eq(posicoes.simbolo, intencao.simbolo)))
        if (new Decimal(negociacao.commission).gt(0) && !['USDT', intencao.simbolo.replace(/USDT$/, '')].includes(negociacao.commissionAsset)) {
          await tx.update(experimentos).set({ status: 'bloqueado', motivo: `Taxa em ${negociacao.commissionAsset}: reconcilie a reserva de taxas antes de retomar este experimento.` }).where(eq(experimentos.id, intencao.idExperimento))
        }
      })
    }
    // Uma ordem executada só termina depois que todas as execuções da corretora entraram no livro.
    const [contabilizado] = await db.select({ qtd: sql<string>`coalesce(sum(${execucoes.quantidade}),0)` }).from(execucoes).where(eq(execucoes.idOrdem, idIntencao))
    if (!new Decimal(contabilizado?.qtd ?? 0).eq(ordem.executedQty)) {
      await db.update(ordens).set({ status: 'INCERTA', ultimoErro: 'Execução detectada; aguardando os negócios completos para reconciliar.', idOrdemBinance: String(ordem.orderId), atualizadoEm: new Date() }).where(eq(ordens.id, idIntencao))
      return
    }
  }
  await db.update(ordens).set({ status: ordem.status, idOrdemBinance: String(ordem.orderId), quantidadeExecutada: ordem.executedQty, valorExecutado: ordem.cummulativeQuoteQty, ultimoErro: null, atualizadoEm: new Date() }).where(eq(ordens.id, idIntencao))
}
export async function reconciliarPendentes() {
  if (!credenciaisDemoProntas()) return
  await verificarConta()
  const [configuracao] = await obterBanco().select().from(configuracoes).where(eq(configuracoes.id, 'principal'))
  const podeEnviar = ambientePermiteEnvio() && !!configuracao?.envioHabilitado
  const pendentes = await obterBanco().select().from(ordens).where(inArray(ordens.status, SITUACOES_PENDENTES)).limit(100)
  for (const intencao of pendentes) {
    if (intencao.status === 'CRIADA') { if (podeEnviar) await enviarIntencao(intencao.id) }
    else await reconciliarIntencao(intencao.id)
  }
}
function validarSimbolo(dadosPar: SimboloCorretora | undefined) {
  if (!dadosPar || dadosPar.status !== 'TRADING' || !dadosPar.isSpotTradingAllowed || !dadosPar.orderTypes.includes('MARKET')) throw new Error('O par está indisponível para ordens Spot a mercado na conta demo.')
  return dadosPar
}
export interface EntradaIntencao { idExperimento: string; simbolo: string; lado: 'BUY' | 'SELL'; chaveDeduplicacao: string; preco: number; motivo: string; origem?: 'ESTRATEGIA' | 'ENCERRAMENTO' | 'MANUAL' }
export async function criarIntencao(entrada: EntradaIntencao) {
  const db = obterBanco()
  await garantirEnvioHabilitado()
  const [existente] = await db.select().from(ordens).where(eq(ordens.chaveDeduplicacao, entrada.chaveDeduplicacao))
  if (existente) return existente
  const [experimento] = await db.select().from(experimentos).where(eq(experimentos.id, entrada.idExperimento))
  if (!experimento || !['ativo', 'pausado', 'encerrando'].includes(experimento.status)) throw new Error('Este experimento não aceita operações.')
  if (entrada.lado === 'BUY' && experimento.status !== 'ativo') throw new Error('Novas entradas estão pausadas neste experimento.')
  const [pendente] = await db.select({ id: ordens.id }).from(ordens).where(and(eq(ordens.idExperimento, entrada.idExperimento), eq(ordens.simbolo, entrada.simbolo), inArray(ordens.status, SITUACOES_PENDENTES))).limit(1)
  if (pendente) throw new Error('Esta moeda já possui uma ordem pendente de reconciliação neste experimento.')
  const [saldo] = await db.select().from(posicoes).where(and(eq(posicoes.idExperimento, entrada.idExperimento), eq(posicoes.simbolo, entrada.simbolo)))
  if (!saldo || !SIMBOLOS_CARTEIRA.includes(entrada.simbolo)) throw new Error('Moeda sem reserva neste experimento.')
  const dadosPar = validarSimbolo((await simbolosCorretora()).find(item => item.symbol === entrada.simbolo))
  let quantidade = '0', valorCotacao = '0'
  if (entrada.lado === 'BUY') {
    if (new Decimal(saldo.quantidade).gt(0)) throw new Error('O experimento já possui uma posição nesta moeda.')
    valorCotacao = new Decimal(saldo.caixa).div('1.01').toDecimalPlaces(Math.min(dadosPar.quoteAssetPrecision, 8), Decimal.ROUND_DOWN).toFixed()
    quantidade = new Decimal(valorCotacao).div(entrada.preco).toFixed()
  } else quantidade = saldo.quantidade
  for (const filtro of dadosPar.filters.filter(item => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(item.filterType))) {
    quantidade = arredondarPasso(quantidade, filtro.stepSize ?? '0')
    if (new Decimal(quantidade).lt(filtro.minQty ?? '0') || (new Decimal(filtro.maxQty ?? '0').gt(0) && new Decimal(quantidade).gt(filtro.maxQty!))) throw new Error('Quantidade fora dos limites de lote da Binance.')
  }
  const valorNocional = entrada.lado === 'BUY' ? new Decimal(valorCotacao) : new Decimal(quantidade).mul(entrada.preco)
  if (!valorNocional.gt(0) || !new Decimal(quantidade).gt(0)) throw new Error('Saldo ou quantidade insuficiente para operar.')
  for (const filtro of dadosPar.filters.filter(item => ['NOTIONAL', 'MIN_NOTIONAL'].includes(item.filterType))) {
    if ((filtro.applyMinToMarket ?? filtro.applyToMarket ?? true) && valorNocional.lt(filtro.minNotional ?? '0')) throw new Error(`Valor inferior ao mínimo do par (${filtro.minNotional} USDT).`)
    if (filtro.applyMaxToMarket && new Decimal(filtro.maxNotional ?? '0').gt(0) && valorNocional.gt(filtro.maxNotional!)) throw new Error('Valor superior ao máximo permitido para este par.')
  }
  const id = randomUUID()
  const [intencao] = await db.insert(ordens).values({ id, idExperimento: entrada.idExperimento, simbolo: entrada.simbolo, lado: entrada.lado, idOrdemCliente: gerarIdOrdemCliente(entrada.idExperimento, id), chaveDeduplicacao: entrada.chaveDeduplicacao, quantidade, valorCotacao: entrada.lado === 'BUY' && dadosPar.quoteOrderQtyMarketAllowed ? valorCotacao : '0', motivo: entrada.motivo, origem: entrada.origem ?? 'ESTRATEGIA' }).onConflictDoNothing().returning()
  if (!intencao) throw new Error('Esta operação já foi registrada.')
  await enviarIntencao(intencao.id)
  const [atualizada] = await db.select().from(ordens).where(eq(ordens.id, intencao.id))
  return atualizada!
}
export async function enviarIntencao(id: string) {
  const db = obterBanco(), [intencao] = await db.select().from(ordens).where(eq(ordens.id, id))
  if (!intencao || intencao.status !== 'CRIADA') return
  await garantirEnvioHabilitado()
  const [reservada] = await db.update(ordens).set({ status: 'ENVIANDO', atualizadoEm: new Date() }).where(and(eq(ordens.id, id), eq(ordens.status, 'CRIADA'))).returning({ id: ordens.id })
  if (!reservada) return
  try {
    const resultado = await enviarOrdem({ symbol: intencao.simbolo, side: intencao.lado, newClientOrderId: intencao.idOrdemCliente, ...(intencao.lado === 'BUY' && new Decimal(intencao.valorCotacao).gt(0) ? { quoteOrderQty: intencao.valorCotacao } : { quantity: intencao.quantidade }) })
    await db.update(ordens).set({ idOrdemBinance: String(resultado.orderId), status: 'INCERTA', atualizadoEm: new Date() }).where(eq(ordens.id, id))
    await reconciliarIntencao(id)
  } catch (erro) {
    const rejeicaoDefinitiva = erro instanceof ErroBinance && !erro.incerta
    // Uma falha depois do POST pode ter acontecido na reconciliação; uma ordem conhecida nunca vira rejeição.
    const [atual] = await db.select({ idOrdemBinance: ordens.idOrdemBinance }).from(ordens).where(eq(ordens.id, id))
    await db.update(ordens).set({ status: rejeicaoDefinitiva && !atual?.idOrdemBinance ? 'REJECTED' : 'INCERTA', ultimoErro: erro instanceof Error ? erro.message.slice(0, 600) : 'Falha de comunicação com a Binance.', atualizadoEm: new Date() }).where(eq(ordens.id, id))
  }
}
