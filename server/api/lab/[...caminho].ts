import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import Decimal from 'decimal.js'
import { waitUntil } from '@vercel/functions'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getMethod, getQuery, getRequestURL, readBody, sendStream, setHeader } from 'h3'
import { z, ZodError, inteiroEntre, numeroEntre, textoEntre } from '../../../shared/validacao'
import { CARTEIRA, FONTE_CARTEIRA, SIMBOLOS_CARTEIRA, ehSimboloCarteira } from '../../../shared/dados/carteira'
import { esquemaOpcoesBacktest, esquemaEstrategia } from '../../../shared/utils/estrategia'
import { obterBanco } from '../../banco'
import { registroAuditoria, backtests, experimentos, execucoes, convites, ordens, posicoes, configuracoes, sinais, instantaneos, estrategias, versoesEstrategia } from '../../banco/esquema'
import { exigirGestor, exigirUsuarioLab } from '../../utils/autenticacao'
import { gerarHashToken } from '../../utils/segredos'
import { criarIntencao, credenciaisDemoProntas, ambientePermiteEnvio, registrarEvento, reconciliarPendentes, reconciliarCarteira, verificarConta } from '../../servicos/corretora'
import { simbolosCorretora, cotacoesMercado } from '../../servicos/binance'
import { executarTrabalhador } from '../../servicos/trabalhador'
import { candlesHistoricos } from '../../servicos/mercado'
import { INTERVALO_MS, type Candle } from '../../../shared/types/lab'
import type { MetricasBacktest } from '../../../shared/types/api'
import { periodosAquecimento } from '../../../shared/motor/indicadores'
import { conjuntoCanonico } from '../../../shared/motor/hash-dados'
import { comConcessao } from '../../servicos/concessao'

function processarEmSegundoPlano() { waitUntil(executarTrabalhador().catch(erro => console.error('trabalhador:', erro instanceof Error ? erro.message : 'erro'))) }
const esquemaId = z.uuid('Identificador inválido.')
export default defineEventHandler(async event => {
  try {
    const usuario = await exigirUsuarioLab(event), metodo = getMethod(event)
    const caminho = getRequestURL(event).pathname.replace(/^\/api\/lab\/?/, '').split('/').filter(Boolean)
    const db = obterBanco(), rota = caminho[0], id = caminho[1]
    if (metodo !== 'GET') await exigirGestor(event)
    if (rota === 'carteira' && metodo === 'GET') return { fonte: FONTE_CARTEIRA, moedas: CARTEIRA, disponibilidade: await simbolosCorretora() }
    if (rota === 'estado' && metodo === 'GET') {
      const [linhasExperimentos, linhasPosicoes, ordensRecentes, execucoesRecentes, sinaisRecentes, configuracao, testes, listaEstrategias, registros] = await Promise.all([
        db.select({ experimento: experimentos, definicao: versoesEstrategia.definicao, idEstrategia: versoesEstrategia.idEstrategia }).from(experimentos).innerJoin(versoesEstrategia, eq(experimentos.idVersaoEstrategia, versoesEstrategia.id)).orderBy(desc(experimentos.criadoEm)).limit(100),
        db.select().from(posicoes).innerJoin(experimentos, eq(experimentos.id, posicoes.idExperimento)).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado', 'encerrado'])).limit(4000),
        db.select().from(ordens).orderBy(desc(ordens.criadoEm)).limit(200),
        db.select({ execucao: execucoes, idExperimento: ordens.idExperimento, motivo: ordens.motivo }).from(execucoes).innerJoin(ordens, eq(ordens.id, execucoes.idOrdem)).orderBy(desc(execucoes.tempo)).limit(500),
        db.select().from(sinais).orderBy(desc(sinais.criadoEm)).limit(100),
        db.select().from(configuracoes).where(eq(configuracoes.id, 'principal')),
        db.select({ id: backtests.id, definicao: backtests.definicao, opcoes: backtests.opcoes, status: backtests.status, progresso: backtests.progresso, erro: backtests.erro, criadoEm: backtests.criadoEm, concluidoEm: backtests.concluidoEm, metricas: sql<MetricasBacktest | null>`CASE WHEN ${backtests.resultado} IS NULL THEN NULL ELSE jsonb_build_object('retornoPct',${backtests.resultado}->'retornoPct','resultadoLiquido',${backtests.resultado}->'resultadoLiquido','drawdownMaximoPct',${backtests.resultado}->'drawdownMaximoPct','taxaAcerto',${backtests.resultado}->'taxaAcerto','operacoesFechadas',${backtests.resultado}->'operacoesFechadas','retornoReferenciaPct',${backtests.resultado}->'retornoReferenciaPct') END` }).from(backtests).orderBy(desc(backtests.criadoEm)).limit(30),
        db.select({ id: estrategias.id, nome: estrategias.nome, descricao: estrategias.descricao, versaoAtual: estrategias.versaoAtual, idVersao: versoesEstrategia.id, definicao: versoesEstrategia.definicao, criadoEm: estrategias.criadoEm }).from(estrategias).innerJoin(versoesEstrategia, and(eq(estrategias.id, versoesEstrategia.idEstrategia), eq(estrategias.versaoAtual, versoesEstrategia.versao))).orderBy(asc(estrategias.criadoEm)),
        db.select().from(registroAuditoria).orderBy(desc(registroAuditoria.criadoEm)).limit(30),
      ])
      return {
        experimentos: linhasExperimentos,
        posicoes: linhasPosicoes.map(linha => linha.posicoes),
        ordens: ordensRecentes,
        execucoes: execucoesRecentes,
        sinais: sinaisRecentes,
        configuracoes: { envioHabilitado: configuracao[0]?.envioHabilitado ?? false, trabalhadorEm: configuracao[0]?.trabalhadorEm ?? null, erroTrabalhador: configuracao[0]?.erroTrabalhador ?? null, credenciaisProntas: credenciaisDemoProntas(), ambientePermiteEnvio: ambientePermiteEnvio() },
        backtests: testes,
        estrategias: listaEstrategias,
        registros,
        usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel },
        atualizadoEm: Date.now(),
      }
    }
    if (rota === 'estrategias' && (metodo === 'POST' || metodo === 'PUT')) {
      const definicao = esquemaEstrategia.parse(await readBody(event))
      const resultado = await db.transaction(async tx => {
        if (metodo === 'PUT') {
          const idEstrategia = esquemaId.parse(id)
          await tx.execute(sql`SELECT id FROM estrategias WHERE id=${idEstrategia} FOR UPDATE`)
          const [anterior] = await tx.select().from(estrategias).where(eq(estrategias.id, idEstrategia))
          if (!anterior) throw createError({ statusCode: 404, statusMessage: 'Estratégia não encontrada.' })
          const idVersao = randomUUID(), versao = anterior.versaoAtual + 1
          await tx.insert(versoesEstrategia).values({ id: idVersao, idEstrategia, versao, definicao })
          await tx.update(estrategias).set({ nome: definicao.nome, descricao: definicao.descricao, versaoAtual: versao }).where(eq(estrategias.id, idEstrategia))
          return { id: idEstrategia, idVersao, versao }
        }
        const idEstrategia = randomUUID(), idVersao = randomUUID()
        await tx.insert(estrategias).values({ id: idEstrategia, nome: definicao.nome, descricao: definicao.descricao })
        await tx.insert(versoesEstrategia).values({ id: idVersao, idEstrategia, versao: 1, definicao })
        return { id: idEstrategia, idVersao, versao: 1 }
      })
      await registrarEvento('estrategia', `Estratégia salva: ${definicao.nome}, versão ${resultado.versao}.`)
      return resultado
    }
    if (rota === 'backtests' && metodo === 'POST' && !id) {
      const corpo = z.object({ idVersaoEstrategia: z.uuid('Escolha uma estratégia válida.'), opcoes: esquemaOpcoesBacktest }, 'Envie a estratégia e as opções do backtest.').parse(await readBody(event))
      const [versao] = await db.select().from(versoesEstrategia).where(eq(versoesEstrategia.id, corpo.idVersaoEstrategia))
      if (!versao) throw createError({ statusCode: 404, statusMessage: 'Versão da estratégia não encontrada.' })
      const [tamanho] = await db.execute(sql`SELECT pg_database_size(current_database()) AS bytes`).then(resultado => resultado.rows)
      if (Number(tamanho?.bytes ?? 0) > 800 * 1024 * 1024) throw createError({ statusCode: 409, statusMessage: 'O banco atingiu 800 MB. Exporte e libere caches antes de iniciar novos testes.' })
      const [pendentes] = await db.select({ quantidade: sql<number>`count(*)` }).from(backtests).where(inArray(backtests.status, ['na_fila', 'executando']))
      if (Number(pendentes?.quantidade ?? 0) >= 5) throw createError({ statusCode: 409, statusMessage: 'A fila já tem cinco testes. Aguarde um deles terminar.' })
      const idTeste = randomUUID()
      await db.insert(backtests).values({ id: idTeste, idVersaoEstrategia: versao.id, definicao: versao.definicao, opcoes: corpo.opcoes })
      processarEmSegundoPlano()
      return { id: idTeste }
    }
    if (rota === 'backtests' && id && metodo === 'GET') {
      const [teste] = await db.select().from(backtests).where(eq(backtests.id, esquemaId.parse(id)))
      if (!teste) throw createError({ statusCode: 404, statusMessage: 'Backtest não encontrado.' })
      if (caminho[2] === 'exportar') {
        if (getQuery(event).formato === 'csv') {
          setHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
          setHeader(event, 'Content-Disposition', `attachment; filename="operacoes-${id}.csv"`)
          const linhas = ['horario_utc,moeda,lado,preco_usdt,quantidade,valor_usdt,taxa_usdt,resultado_usdt,motivo', ...(teste.resultado?.negociacoes ?? []).map(negociacao => [new Date(negociacao.tempo).toISOString(), negociacao.simbolo, negociacao.lado, negociacao.preco, negociacao.quantidade, negociacao.valor, negociacao.taxa, negociacao.resultado ?? '', negociacao.motivo].map(valor => `"${String(valor).replaceAll('"', '""')}"`).join(','))]
          return sendStream(event, Readable.from(['﻿', linhas.join('\n')]))
        }
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="backtest-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify(teste)]))
      }
      if (caminho[2] === 'dados') {
        const dados: Record<string, Candle[]> = {}, inicio = teste.opcoes.inicio - periodosAquecimento(teste.definicao) * INTERVALO_MS[teste.definicao.intervalo]
        for (const simbolo of SIMBOLOS_CARTEIRA) dados[simbolo] = await candlesHistoricos(simbolo, teste.definicao.intervalo, inicio, teste.opcoes.fim)
        const hashDados = createHash('sha256').update(conjuntoCanonico(dados)).digest('hex')
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="dados-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify({ definicao: teste.definicao, opcoes: teste.opcoes, carteira: FONTE_CARTEIRA, hashDados, hashOriginal: teste.resultado?.hashDados, confereComOriginal: hashDados === teste.resultado?.hashDados, dados })]))
      }
      if (teste.resultado) return { ...teste, resultado: { ...teste.resultado, negociacoes: teste.resultado.negociacoes.slice(-5000) }, totalNegociacoes: teste.resultado.negociacoes.length }
      return teste
    }
    if (rota === 'backtests' && id && caminho[2] === 'repetir' && metodo === 'POST') {
      await db.update(backtests).set({ status: 'na_fila', erro: null, progresso: 0 }).where(and(eq(backtests.id, esquemaId.parse(id)), eq(backtests.status, 'falhou')))
      processarEmSegundoPlano(); return { ok: true }
    }
    if (rota === 'experimentos' && metodo === 'POST' && !id) {
      const corpo = z.object({ nome: textoEntre(3, 90, 'o nome do experimento'), idVersaoEstrategia: z.uuid('Escolha uma estratégia válida.'), orcamento: numeroEntre(200, 1e8, 'O orçamento', 'USDT') }, 'Envie o nome, a estratégia e o orçamento do experimento.').parse(await readBody(event))
      if (!ambientePermiteEnvio()) throw createError({ statusCode: 409, statusMessage: 'Configure a conexão demo e habilite ALLOW_DEMO_TRADING antes de iniciar.' })
      const resultado = await comConcessao('execucao', async () => {
        const { conta } = await reconciliarCarteira(), simbolos = await simbolosCorretora()
        const minimo = Math.max(5, ...simbolos.flatMap(item => item.filters.map(filtro => Number(filtro.minNotional ?? 0)))) * SIMBOLOS_CARTEIRA.length * 1.01
        if (corpo.orcamento < minimo) throw new Error(`O orçamento mínimo para dividir entre as 40 moedas é ${minimo.toFixed(2)} USDT.`)
        const disponivel = new Decimal(conta.balances.find(saldo => saldo.asset === 'USDT')?.free ?? 0)
        const idExperimento = randomUUID()
        await db.transaction(async tx => {
          await tx.execute(sql`SELECT id FROM configuracoes WHERE id='principal' FOR UPDATE`)
          const [versao] = await tx.select().from(versoesEstrategia).where(eq(versoesEstrategia.id, corpo.idVersaoEstrategia))
          if (!versao) throw new Error('Estratégia não encontrada.')
          const ativos = await tx.select({ id: experimentos.id }).from(experimentos).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado']))
          if (ativos.length >= 5) throw new Error('O limite inicial é de cinco experimentos demo abertos.')
          const [reservado] = await tx.select({ caixa: sql<string>`coalesce(sum(${posicoes.caixa}),0)` }).from(posicoes).innerJoin(experimentos, eq(experimentos.id, posicoes.idExperimento)).where(inArray(experimentos.status, ['ativo', 'pausado', 'encerrando', 'bloqueado']))
          if (new Decimal(corpo.orcamento).gt(disponivel.minus(reservado?.caixa ?? 0))) throw new Error('O saldo USDT livre, descontadas as reservas dos outros experimentos, é insuficiente.')
          await tx.insert(experimentos).values({ id: idExperimento, nome: corpo.nome, idVersaoEstrategia: versao.id, orcamento: String(corpo.orcamento) })
          const alocacao = new Decimal(corpo.orcamento).div(40).toFixed(18, Decimal.ROUND_DOWN)
          await tx.insert(posicoes).values(SIMBOLOS_CARTEIRA.map(simbolo => ({ idExperimento, simbolo, caixa: alocacao, caixaInicial: alocacao })))
        })
        return { id: idExperimento }
      })
      if (!resultado) throw createError({ statusCode: 409, statusMessage: 'O motor está processando outro lote. Tente novamente em alguns instantes.' })
      processarEmSegundoPlano(); return resultado
    }
    if (rota === 'experimentos' && id && caminho[2] === 'acao' && metodo === 'POST') {
      const { acao } = z.object({ acao: z.enum(['pausar', 'retomar', 'encerrar'], 'Ação inválida: use pausar, retomar ou encerrar.') }, 'Informe a ação do experimento.').parse(await readBody(event))
      const idExperimento = esquemaId.parse(id)
      const [atual] = await db.select().from(experimentos).where(eq(experimentos.id, idExperimento))
      if (!atual || atual.status === 'encerrado') throw createError({ statusCode: 409, statusMessage: 'Este experimento já foi encerrado ou não existe.' })
      if (atual.status === 'bloqueado' && acao !== 'encerrar') { await reconciliarCarteira(); throw createError({ statusCode: 409, statusMessage: 'Revise a divergência registrada antes de retomar este experimento.' }) }
      await db.update(experimentos).set({ status: acao === 'pausar' ? 'pausado' : acao === 'retomar' ? 'ativo' : 'encerrando', motivo: acao === 'pausar' ? 'Novas entradas pausadas; saídas pelas regras continuam.' : null }).where(eq(experimentos.id, idExperimento))
      await registrarEvento('experimento', `${atual.nome}: ${acao}.`)
      processarEmSegundoPlano(); return { ok: true }
    }
    if (rota === 'ordens' && id === 'manual' && metodo === 'POST') {
      const corpo = z.object({ idExperimento: z.uuid('Escolha um experimento válido.'), idRequisicao: z.uuid('Identificador da requisição inválido.'), simbolo: z.string('Informe a moeda.').refine(ehSimboloCarteira, 'Moeda fora da carteira da pesquisa.'), lado: z.enum(['BUY', 'SELL'], 'Escolha compra ou venda.') }, 'Envie os dados da ordem manual.').parse(await readBody(event))
      const resultado = await comConcessao('execucao', async () => {
        await reconciliarPendentes()
        await reconciliarCarteira()
        const preco = (await cotacoesMercado()).find(item => item.simbolo === corpo.simbolo)?.preco
        if (!preco) throw new Error('Preço de referência indisponível.')
        const intencao = await criarIntencao({ idExperimento: corpo.idExperimento, simbolo: corpo.simbolo, lado: corpo.lado, preco, chaveDeduplicacao: `manual:${corpo.idRequisicao}`, motivo: 'Intervenção manual solicitada no laboratório.', origem: 'MANUAL' })
        await db.update(experimentos).set({ intervencoesManuais: sql`(SELECT count(*)::integer FROM ordens WHERE id_experimento=${corpo.idExperimento} AND origem='MANUAL')` }).where(eq(experimentos.id, corpo.idExperimento))
        return intencao
      })
      if (!resultado) throw createError({ statusCode: 409, statusMessage: 'O motor está em processamento. Aguarde antes de enviar a ordem.' })
      return resultado
    }
    if (rota === 'conexao' && metodo === 'POST') { await exigirGestor(event); const conta = await verificarConta(); return { ok: true, podeOperar: conta.canTrade, saldos: conta.balances.filter(saldo => new Decimal(saldo.free).plus(saldo.locked).gt(0)) } }
    if (rota === 'configuracoes' && metodo === 'POST') {
      const { envioHabilitado } = z.object({ envioHabilitado: z.boolean('Informe se o envio de ordens fica habilitado.') }, 'Informe se o envio de ordens fica habilitado.').parse(await readBody(event))
      if (envioHabilitado) { if (!ambientePermiteEnvio()) throw new Error('O ambiente não permite envios. Configure ALLOW_DEMO_TRADING=true.'); await reconciliarCarteira() }
      await db.update(configuracoes).set({ envioHabilitado }).where(eq(configuracoes.id, 'principal'))
      await registrarEvento('controle', envioHabilitado ? 'Envio de ordens demo habilitado.' : 'Envio de ordens demo suspenso pelo controle geral.')
      return { ok: true }
    }
    if (rota === 'trabalhador' && metodo === 'POST') { processarEmSegundoPlano(); return { aceito: true } }
    if (rota === 'convites' && metodo === 'GET') {
      await exigirGestor(event)
      return db.select({
        id: convites.id, nome: convites.nome, email: convites.email, papel: convites.papel,
        expiraEm: convites.expiraEm, resgatadoEm: convites.resgatadoEm, revogadoEm: convites.revogadoEm,
      }).from(convites).orderBy(desc(convites.criadoEm)).limit(100)
    }
    if (rota === 'convites' && metodo === 'POST' && !id) {
      const { email, papel, dias } = z.object({
        email: z.string('Informe o e-mail da Conta do Google.').trim().toLowerCase().pipe(z.email({ error: 'Informe o e-mail da Conta do Google.' }).max(320, 'O e-mail pode ter até 320 caracteres.')),
        papel: z.enum(convites.papel.enumValues, 'Papel inválido: use orientador ou avaliador.').default('avaliador'),
        dias: inteiroEntre(1, 30, 'A validade do convite, em dias,').default(7),
      }, 'Envie o e-mail e o papel do convite.').parse(await readBody(event))
      const codigo = randomBytes(32).toString('base64url'), idConvite = randomUUID()
      await db.insert(convites).values({ id: idConvite, email, papel, hashCodigo: gerarHashToken(codigo), expiraEm: new Date(Date.now() + dias * 86400000) })
      return { id: idConvite, caminho: `/convite?codigo=${codigo}` }
    }
    if (rota === 'convites' && id && caminho[2] === 'revogar' && metodo === 'POST') { await db.update(convites).set({ revogadoEm: new Date() }).where(eq(convites.id, esquemaId.parse(id))); return { ok: true } }
    if (rota === 'armazenamento' && metodo === 'GET') { await exigirGestor(event); const resultado = await db.execute(sql`SELECT pg_database_size(current_database())::bigint AS bytes`); return { bytes: Number(resultado.rows[0]?.bytes ?? 0), limiteGratuitoBytes: 1073741824 } }
    if (rota === 'agendador' && metodo === 'GET') { await exigirGestor(event); return { url: `${getRequestURL(event).origin}/api/cron`, autorizacao: `Bearer ${process.env.CRON_SECRET ?? ''}`, agenda: '1,16,31,46 * * * *', fusoHorario: 'UTC', metodo: 'POST' } }
    if (rota === 'instantaneos' && metodo === 'GET') { const idExperimento = z.uuid('Escolha um experimento válido.').parse(getQuery(event).idExperimento); return db.select().from(instantaneos).where(eq(instantaneos.idExperimento, idExperimento)).orderBy(asc(instantaneos.tempo)).limit(10000) }
    throw createError({ statusCode: 404, statusMessage: 'Recurso não encontrado.' })
  } catch (erro) {
    if (erro instanceof ZodError) throw createError({ statusCode: 400, statusMessage: erro.issues[0]?.message ?? 'Dados inválidos.' })
    if (erro && typeof erro === 'object' && 'statusCode' in erro) throw erro
    throw createError({ statusCode: 400, statusMessage: erro instanceof Error ? erro.message.slice(0, 600) : 'Não foi possível concluir a operação.' })
  }
})
