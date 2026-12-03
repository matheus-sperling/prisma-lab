import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import Decimal from 'decimal.js'
import { waitUntil } from '@vercel/functions'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getMethod, getQuery, getRequestURL, readBody, sendStream, setHeader } from 'h3'
import { z, ZodError, integerBetween, numberBetween, textBetween } from '../../../shared/validation'
import { PORTFOLIO, PORTFOLIO_SOURCE, PORTFOLIO_SYMBOLS, isPortfolioSymbol } from '../../../shared/data/portfolio'
import { backtestOptionsSchema, strategySchema } from '../../../shared/utils/strategy'
import { getDatabase } from '../../database'
import { auditLog, backtests, experiments, fills, invites, orders, positions, settings, signals, snapshots, strategies, strategyVersions } from '../../database/schema'
import { requireManager, requireLabUser } from '../../utils/auth'
import { hashToken } from '../../utils/secrets'
import { createIntent, hasDemoCredentials, isTradingAllowedHere, logEvent, reconcilePendingOrders, reconcilePortfolio, verifyAccount } from '../../services/broker'
import { getBrokerSymbols, getMarketTickers } from '../../services/binance'
import { runWorker } from '../../services/worker'
import { getHistoricalCandles } from '../../services/market'
import { INTERVAL_MS, type Candle } from '../../../shared/types/lab'
import type { BacktestMetrics } from '../../../shared/types/api'
import { getWarmupPeriods } from '../../../shared/engine/indicators'
import { composeCanonicalDataset } from '../../../shared/engine/data-hash'
import { withLease } from '../../services/lease'

function processInBackground() { waitUntil(runWorker().catch(error => console.error('worker:', error instanceof Error ? error.message : 'error'))) }
const idSchema = z.uuid('Identificador inválido.')
export default defineEventHandler(async event => {
  try {
    const user = await requireLabUser(event), method = getMethod(event)
    const path = getRequestURL(event).pathname.replace(/^\/api\/lab\/?/, '').split('/').filter(Boolean)
    const database = getDatabase(), route = path[0], id = path[1]
    if (method !== 'GET') await requireManager(event)
    if (route === 'portfolio' && method === 'GET') return { source: PORTFOLIO_SOURCE, coins: PORTFOLIO, availability: await getBrokerSymbols() }
    if (route === 'state' && method === 'GET') {
      const [experimentRows, positionRows, recentOrders, recentFills, recentSignals, setting, backtestSummaries, strategyRows, auditEntries] = await Promise.all([
        database.select({ experiment: experiments, definition: strategyVersions.definition, strategyId: strategyVersions.strategyId }).from(experiments).innerJoin(strategyVersions, eq(experiments.strategyVersionId, strategyVersions.id)).orderBy(desc(experiments.createdAt)).limit(100),
        database.select().from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked', 'closed'])).limit(4000),
        database.select().from(orders).orderBy(desc(orders.createdAt)).limit(200),
        database.select({ fill: fills, experimentId: orders.experimentId, reason: orders.reason }).from(fills).innerJoin(orders, eq(orders.id, fills.orderId)).orderBy(desc(fills.time)).limit(500),
        database.select().from(signals).orderBy(desc(signals.createdAt)).limit(100),
        database.select().from(settings).where(eq(settings.id, 'main')),
        database.select({ id: backtests.id, definition: backtests.definition, options: backtests.options, status: backtests.status, progress: backtests.progress, error: backtests.error, createdAt: backtests.createdAt, completedAt: backtests.completedAt, metrics: sql<BacktestMetrics | null>`CASE WHEN ${backtests.result} IS NULL THEN NULL ELSE jsonb_build_object('returnPercent',${backtests.result}->'returnPercent','netPnl',${backtests.result}->'netPnl','maxDrawdownPercent',${backtests.result}->'maxDrawdownPercent','winRate',${backtests.result}->'winRate','closedTradeCount',${backtests.result}->'closedTradeCount','benchmarkReturnPercent',${backtests.result}->'benchmarkReturnPercent') END` }).from(backtests).orderBy(desc(backtests.createdAt)).limit(30),
        database.select({ id: strategies.id, name: strategies.name, description: strategies.description, currentVersion: strategies.currentVersion, versionId: strategyVersions.id, definition: strategyVersions.definition, createdAt: strategies.createdAt }).from(strategies).innerJoin(strategyVersions, and(eq(strategies.id, strategyVersions.strategyId), eq(strategies.currentVersion, strategyVersions.version))).orderBy(asc(strategies.createdAt)),
        database.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(30),
      ])
      return {
        experiments: experimentRows,
        positions: positionRows.map(row => row.positions),
        orders: recentOrders,
        fills: recentFills,
        signals: recentSignals,
        settings: { isTradingEnabled: setting[0]?.isTradingEnabled ?? false, lastWorkerAt: setting[0]?.lastWorkerAt ?? null, lastWorkerError: setting[0]?.lastWorkerError ?? null, hasDemoCredentials: hasDemoCredentials(), isTradingAllowedHere: isTradingAllowedHere() },
        backtests: backtestSummaries,
        strategies: strategyRows,
        auditEntries,
        user: { id: user.id, name: user.name, role: user.role },
        updatedAt: Date.now(),
      }
    }
    if (route === 'strategies' && (method === 'POST' || method === 'PUT')) {
      const definition = strategySchema.parse(await readBody(event))
      const result = await database.transaction(async tx => {
        if (method === 'PUT') {
          const strategyId = idSchema.parse(id)
          await tx.execute(sql`SELECT id FROM strategies WHERE id=${strategyId} FOR UPDATE`)
          const [previous] = await tx.select().from(strategies).where(eq(strategies.id, strategyId))
          if (!previous) throw createError({ statusCode: 404, statusMessage: 'Estratégia não encontrada.' })
          const versionId = randomUUID(), version = previous.currentVersion + 1
          await tx.insert(strategyVersions).values({ id: versionId, strategyId, version, definition })
          await tx.update(strategies).set({ name: definition.name, description: definition.description, currentVersion: version }).where(eq(strategies.id, strategyId))
          return { id: strategyId, versionId, version }
        }
        const strategyId = randomUUID(), versionId = randomUUID()
        await tx.insert(strategies).values({ id: strategyId, name: definition.name, description: definition.description })
        await tx.insert(strategyVersions).values({ id: versionId, strategyId, version: 1, definition })
        return { id: strategyId, versionId, version: 1 }
      })
      await logEvent('strategy', `Estratégia salva: ${definition.name}, versão ${result.version}.`)
      return result
    }
    if (route === 'backtests' && method === 'POST' && !id) {
      const body = z.object({ strategyVersionId: z.uuid('Escolha uma estratégia válida.'), options: backtestOptionsSchema }, 'Envie a estratégia e as opções do backtest.').parse(await readBody(event))
      const [version] = await database.select().from(strategyVersions).where(eq(strategyVersions.id, body.strategyVersionId))
      if (!version) throw createError({ statusCode: 404, statusMessage: 'Versão da estratégia não encontrada.' })
      const [size] = await database.execute(sql`SELECT pg_database_size(current_database()) AS bytes`).then(result => result.rows)
      if (Number(size?.bytes ?? 0) > 800 * 1024 * 1024) throw createError({ statusCode: 409, statusMessage: 'O banco atingiu 800 MB. Exporte e libere caches antes de iniciar novos testes.' })
      const [pending] = await database.select({ count: sql<number>`count(*)` }).from(backtests).where(inArray(backtests.status, ['queued', 'running']))
      if (Number(pending?.count ?? 0) >= 5) throw createError({ statusCode: 409, statusMessage: 'A fila já tem cinco testes. Aguarde um deles terminar.' })
      const backtestId = randomUUID()
      await database.insert(backtests).values({ id: backtestId, strategyVersionId: version.id, definition: version.definition, options: body.options })
      processInBackground()
      return { id: backtestId }
    }
    if (route === 'backtests' && id && method === 'GET') {
      const [backtest] = await database.select().from(backtests).where(eq(backtests.id, idSchema.parse(id)))
      if (!backtest) throw createError({ statusCode: 404, statusMessage: 'Backtest não encontrado.' })
      if (path[2] === 'export') {
        if (getQuery(event).format === 'csv') {
          setHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
          setHeader(event, 'Content-Disposition', `attachment; filename="operacoes-${id}.csv"`)
          const rows = ['horario_utc,moeda,lado,preco_usdt,quantidade,valor_usdt,taxa_usdt,resultado_usdt,motivo', ...(backtest.result?.trades ?? []).map(trade => [new Date(trade.time).toISOString(), trade.symbol, trade.side, trade.price, trade.quantity, trade.quoteAmount, trade.fee, trade.pnl ?? '', trade.reason].map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))]
          return sendStream(event, Readable.from(['﻿', rows.join('\n')]))
        }
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="backtest-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify(backtest)]))
      }
      if (path[2] === 'data') {
        const data: Record<string, Candle[]> = {}, start = backtest.options.startTime - getWarmupPeriods(backtest.definition) * INTERVAL_MS[backtest.definition.interval]
        for (const symbol of PORTFOLIO_SYMBOLS) data[symbol] = await getHistoricalCandles(symbol, backtest.definition.interval, start, backtest.options.endTime)
        const dataHash = createHash('sha256').update(composeCanonicalDataset(data)).digest('hex')
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="dados-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify({ definition: backtest.definition, options: backtest.options, portfolio: PORTFOLIO_SOURCE, dataHash, originalDataHash: backtest.result?.dataHash, matchesOriginal: dataHash === backtest.result?.dataHash, data })]))
      }
      if (backtest.result) return { ...backtest, result: { ...backtest.result, trades: backtest.result.trades.slice(-5000) }, totalTradeCount: backtest.result.trades.length }
      return backtest
    }
    if (route === 'backtests' && id && path[2] === 'retry' && method === 'POST') {
      await database.update(backtests).set({ status: 'queued', error: null, progress: 0 }).where(and(eq(backtests.id, idSchema.parse(id)), eq(backtests.status, 'failed')))
      processInBackground(); return { ok: true }
    }
    if (route === 'experiments' && method === 'POST' && !id) {
      const body = z.object({ name: textBetween(3, 90, 'o nome do experimento'), strategyVersionId: z.uuid('Escolha uma estratégia válida.'), budget: numberBetween(200, 1e8, 'O orçamento', 'USDT') }, 'Envie o nome, a estratégia e o orçamento do experimento.').parse(await readBody(event))
      if (!isTradingAllowedHere()) throw createError({ statusCode: 409, statusMessage: 'Configure a conexão demo e habilite ALLOW_DEMO_TRADING antes de iniciar.' })
      const result = await withLease('execution', async () => {
        const { account } = await reconcilePortfolio(), symbols = await getBrokerSymbols()
        const minimum = Math.max(5, ...symbols.flatMap(item => item.filters.map(filter => Number(filter.minNotional ?? 0)))) * PORTFOLIO_SYMBOLS.length * 1.01
        if (body.budget < minimum) throw new Error(`O orçamento mínimo para dividir entre as 40 moedas é ${minimum.toFixed(2)} USDT.`)
        const available = new Decimal(account.balances.find(balance => balance.asset === 'USDT')?.free ?? 0)
        const experimentId = randomUUID()
        await database.transaction(async tx => {
          await tx.execute(sql`SELECT id FROM settings WHERE id='main' FOR UPDATE`)
          const [version] = await tx.select().from(strategyVersions).where(eq(strategyVersions.id, body.strategyVersionId))
          if (!version) throw new Error('Estratégia não encontrada.')
          const activeExperiments = await tx.select({ id: experiments.id }).from(experiments).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
          if (activeExperiments.length >= 5) throw new Error('O limite inicial é de cinco experimentos demo abertos.')
          const [reserved] = await tx.select({ cash: sql<string>`coalesce(sum(${positions.cash}),0)` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
          if (new Decimal(body.budget).gt(available.minus(reserved?.cash ?? 0))) throw new Error('O saldo USDT livre, descontadas as reservas dos outros experimentos, é insuficiente.')
          await tx.insert(experiments).values({ id: experimentId, name: body.name, strategyVersionId: version.id, budget: String(body.budget) })
          const allocation = new Decimal(body.budget).div(40).toFixed(18, Decimal.ROUND_DOWN)
          await tx.insert(positions).values(PORTFOLIO_SYMBOLS.map(symbol => ({ experimentId, symbol, cash: allocation, initialCash: allocation })))
        })
        return { id: experimentId }
      })
      if (!result) throw createError({ statusCode: 409, statusMessage: 'O motor está processando outro lote. Tente novamente em alguns instantes.' })
      processInBackground(); return result
    }
    if (route === 'experiments' && id && path[2] === 'action' && method === 'POST') {
      const { action } = z.object({ action: z.enum(['pause', 'resume', 'close'], 'Ação inválida: use pausar, retomar ou encerrar.') }, 'Informe a ação do experimento.').parse(await readBody(event))
      const experimentId = idSchema.parse(id)
      const [current] = await database.select().from(experiments).where(eq(experiments.id, experimentId))
      if (!current || current.status === 'closed') throw createError({ statusCode: 409, statusMessage: 'Este experimento já foi encerrado ou não existe.' })
      if (current.status === 'blocked' && action !== 'close') { await reconcilePortfolio(); throw createError({ statusCode: 409, statusMessage: 'Revise a divergência registrada antes de retomar este experimento.' }) }
      await database.update(experiments).set({ status: action === 'pause' ? 'paused' : action === 'resume' ? 'active' : 'closing', reason: action === 'pause' ? 'Novas entradas pausadas; saídas pelas regras continuam.' : null }).where(eq(experiments.id, experimentId))
      await logEvent('experiment', `${current.name}: ${action}.`)
      processInBackground(); return { ok: true }
    }
    if (route === 'orders' && id === 'manual' && method === 'POST') {
      const body = z.object({ experimentId: z.uuid('Escolha um experimento válido.'), requestId: z.uuid('Identificador da requisição inválido.'), symbol: z.string('Informe a moeda.').refine(isPortfolioSymbol, 'Moeda fora da carteira da pesquisa.'), side: z.enum(['BUY', 'SELL'], 'Escolha compra ou venda.') }, 'Envie os dados da ordem manual.').parse(await readBody(event))
      const result = await withLease('execution', async () => {
        await reconcilePendingOrders()
        await reconcilePortfolio()
        const price = (await getMarketTickers()).find(item => item.symbol === body.symbol)?.price
        if (!price) throw new Error('Preço de referência indisponível.')
        const intent = await createIntent({ experimentId: body.experimentId, symbol: body.symbol, side: body.side, price, deduplicationKey: `manual:${body.requestId}`, reason: 'Intervenção manual solicitada no laboratório.', source: 'MANUAL' })
        await database.update(experiments).set({ manualInterventionCount: sql`(SELECT count(*)::integer FROM orders WHERE experiment_id=${body.experimentId} AND source='MANUAL')` }).where(eq(experiments.id, body.experimentId))
        return intent
      })
      if (!result) throw createError({ statusCode: 409, statusMessage: 'O motor está em processamento. Aguarde antes de enviar a ordem.' })
      return result
    }
    if (route === 'connection' && method === 'POST') { await requireManager(event); const account = await verifyAccount(); return { ok: true, canTrade: account.canTrade, balances: account.balances.filter(balance => new Decimal(balance.free).plus(balance.locked).gt(0)) } }
    if (route === 'settings' && method === 'POST') {
      const { isTradingEnabled } = z.object({ isTradingEnabled: z.boolean('Informe se o envio de ordens fica habilitado.') }, 'Informe se o envio de ordens fica habilitado.').parse(await readBody(event))
      if (isTradingEnabled) { if (!isTradingAllowedHere()) throw new Error('O ambiente não permite envios. Configure ALLOW_DEMO_TRADING=true.'); await reconcilePortfolio() }
      await database.update(settings).set({ isTradingEnabled }).where(eq(settings.id, 'main'))
      await logEvent('control', isTradingEnabled ? 'Envio de ordens demo habilitado.' : 'Envio de ordens demo suspenso pelo controle geral.')
      return { ok: true }
    }
    if (route === 'worker' && method === 'POST') { processInBackground(); return { isAccepted: true } }
    if (route === 'invites' && method === 'GET') {
      await requireManager(event)
      return database.select({
        id: invites.id, name: invites.name, email: invites.email, role: invites.role,
        expiresAt: invites.expiresAt, redeemedAt: invites.redeemedAt, revokedAt: invites.revokedAt,
      }).from(invites).orderBy(desc(invites.createdAt)).limit(100)
    }
    if (route === 'invites' && method === 'POST' && !id) {
      const { email, role, days } = z.object({
        email: z.string('Informe o e-mail da Conta do Google.').trim().toLowerCase().pipe(z.email({ error: 'Informe o e-mail da Conta do Google.' }).max(320, 'O e-mail pode ter até 320 caracteres.')),
        role: z.enum(invites.role.enumValues, 'Papel inválido: use orientador ou avaliador.').default('reviewer'),
        days: integerBetween(1, 30, 'A validade do convite, em dias,').default(7),
      }, 'Envie o e-mail e o papel do convite.').parse(await readBody(event))
      const code = randomBytes(32).toString('base64url'), inviteId = randomUUID()
      await database.insert(invites).values({ id: inviteId, email, role, codeHash: hashToken(code), expiresAt: new Date(Date.now() + days * 86400000) })
      return { id: inviteId, path: `/convite?codigo=${code}` }
    }
    if (route === 'invites' && id && path[2] === 'revoke' && method === 'POST') { await database.update(invites).set({ revokedAt: new Date() }).where(eq(invites.id, idSchema.parse(id))); return { ok: true } }
    if (route === 'storage' && method === 'GET') { await requireManager(event); const result = await database.execute(sql`SELECT pg_database_size(current_database())::bigint AS bytes`); return { bytes: Number(result.rows[0]?.bytes ?? 0), freeTierLimitBytes: 1073741824 } }
    if (route === 'scheduler' && method === 'GET') { await requireManager(event); return { url: `${getRequestURL(event).origin}/api/cron`, authorization: `Bearer ${process.env.CRON_SECRET ?? ''}`, schedule: '1,16,31,46 * * * *', timeZone: 'UTC', method: 'POST' } }
    if (route === 'snapshots' && method === 'GET') { const experimentId = z.uuid('Escolha um experimento válido.').parse(getQuery(event).experimentId); return database.select().from(snapshots).where(eq(snapshots.experimentId, experimentId)).orderBy(asc(snapshots.time)).limit(10000) }
    throw createError({ statusCode: 404, statusMessage: 'Recurso não encontrado.' })
  } catch (error) {
    if (error instanceof ZodError) throw createError({ statusCode: 400, statusMessage: error.issues[0]?.message ?? 'Dados inválidos.' })
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createError({ statusCode: 400, statusMessage: error instanceof Error ? error.message.slice(0, 600) : 'Não foi possível concluir a operação.' })
  }
})
