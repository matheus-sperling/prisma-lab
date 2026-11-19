import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import Decimal from 'decimal.js'
import { waitUntil } from '@vercel/functions'
import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getMethod, getQuery, getRequestURL, readBody, sendStream, setHeader } from 'h3'
import { z, ZodError } from 'zod'
import { PORTFOLIO, PORTFOLIO_SOURCE, PORTFOLIO_SYMBOLS, isPortfolioSymbol } from '../../../shared/data/portfolio'
import { backtestOptionsSchema, strategySchema } from '../../../shared/utils/strategy'
import { getDb } from '../../db'
import { auditLog, backtests, experiments, fills, invites, orders, positions, settings, signals, snapshots, strategies, strategyVersions } from '../../db/schema'
import { requireAdmin, requireLabUser } from '../../utils/auth'
import { hashToken } from '../../utils/secrets'
import { createIntent, demoCredentialsReady, environmentAllowsTrading, logEvent, reconcilePending, reconcileWallet, verifyAccount } from '../../services/broker'
import { exchangeSymbols, marketTickers } from '../../services/binance'
import { runWorker } from '../../services/worker'
import { historicalCandles } from '../../services/market'
import { INTERVAL_MS, type Candle } from '../../../shared/types/lab'
import { warmupPeriods } from '../../../shared/engine/indicators'
import { canonicalDataset } from '../../../shared/engine/data-hash'
import { withLease } from '../../services/lease'

function background() { waitUntil(runWorker().catch(error => console.error('worker:', error instanceof Error ? error.message : 'error'))) }
const idSchema = z.uuid()
export default defineEventHandler(async event => {
  try {
    const user = await requireLabUser(event), method = getMethod(event)
    const path = getRequestURL(event).pathname.replace(/^\/api\/lab\/?/, '').split('/').filter(Boolean)
    const db = getDb(), route = path[0], id = path[1]
    if (method !== 'GET') await requireAdmin(event)
    if (route === 'portfolio' && method === 'GET') return { source: PORTFOLIO_SOURCE, coins: PORTFOLIO, availability: await exchangeSymbols() }
    if (route === 'state' && method === 'GET') {
      const [runs, buckets, recentOrders, recentFills, recentSignals, config, jobs, strategyList, logs] = await Promise.all([
        db.select({ experiment: experiments, definition: strategyVersions.definition, strategyId: strategyVersions.strategyId }).from(experiments).innerJoin(strategyVersions, eq(experiments.strategyVersionId, strategyVersions.id)).orderBy(desc(experiments.createdAt)).limit(100),
        db.select().from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked', 'closed'])).limit(4000),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(200),
        db.select({ fill: fills, experimentId: orders.experimentId, reason: orders.reason }).from(fills).innerJoin(orders, eq(orders.id, fills.orderId)).orderBy(desc(fills.time)).limit(500),
        db.select().from(signals).orderBy(desc(signals.createdAt)).limit(100),
        db.select().from(settings).where(eq(settings.id, 'main')),
        db.select({ id: backtests.id, definition: backtests.definition, options: backtests.options, status: backtests.status, progress: backtests.progress, error: backtests.error, createdAt: backtests.createdAt, completedAt: backtests.completedAt, metrics: sql<{ returnPct: number; netPnl: number; maxDrawdownPct: number; winRate: number | null; closedTrades: number; benchmarkReturnPct: number } | null>`CASE WHEN ${backtests.result} IS NULL THEN NULL ELSE jsonb_build_object('returnPct',${backtests.result}->'returnPct','netPnl',${backtests.result}->'netPnl','maxDrawdownPct',${backtests.result}->'maxDrawdownPct','winRate',${backtests.result}->'winRate','closedTrades',${backtests.result}->'closedTrades','benchmarkReturnPct',${backtests.result}->'benchmarkReturnPct') END` }).from(backtests).orderBy(desc(backtests.createdAt)).limit(30),
        db.select({ id: strategies.id, name: strategies.name, description: strategies.description, currentVersion: strategies.currentVersion, versionId: strategyVersions.id, definition: strategyVersions.definition, createdAt: strategies.createdAt }).from(strategies).innerJoin(strategyVersions, and(eq(strategies.id, strategyVersions.strategyId), eq(strategies.currentVersion, strategyVersions.version))).orderBy(asc(strategies.createdAt)),
        db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(30),
      ])
      return { experiments: runs, positions: buckets.map(row => row.positions), orders: recentOrders, fills: recentFills, signals: recentSignals, settings: { tradingEnabled: config[0]?.tradingEnabled ?? false, lastWorkerAt: config[0]?.lastWorkerAt ?? null, lastWorkerError: config[0]?.lastWorkerError ?? null, credentialsReady: demoCredentialsReady(), environmentAllowsTrading: environmentAllowsTrading() }, backtests: jobs, strategies: strategyList, logs, user, updatedAt: Date.now() }
    }
    if (route === 'strategies' && (method === 'POST' || method === 'PUT')) {
      const definition = strategySchema.parse(await readBody(event))
      const result = await db.transaction(async tx => {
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
      const body = z.object({ strategyVersionId: z.uuid(), options: backtestOptionsSchema }).parse(await readBody(event))
      const [version] = await db.select().from(strategyVersions).where(eq(strategyVersions.id, body.strategyVersionId))
      if (!version) throw createError({ statusCode: 404, statusMessage: 'Versão da estratégia não encontrada.' })
      const [size] = await db.execute(sql`SELECT pg_database_size(current_database()) AS bytes`).then(result => result.rows)
      if (Number(size?.bytes ?? 0) > 800 * 1024 * 1024) throw createError({ statusCode: 409, statusMessage: 'O banco atingiu 800 MB. Exporte e libere caches antes de iniciar novos testes.' })
      const [pending] = await db.select({ count: sql<number>`count(*)` }).from(backtests).where(inArray(backtests.status, ['queued', 'running']))
      if (Number(pending?.count ?? 0) >= 5) throw createError({ statusCode: 409, statusMessage: 'A fila já tem cinco testes. Aguarde um deles terminar.' })
      const jobId = randomUUID()
      await db.insert(backtests).values({ id: jobId, strategyVersionId: version.id, definition: version.definition, options: body.options })
      background()
      return { id: jobId }
    }
    if (route === 'backtests' && id && method === 'GET') {
      const [job] = await db.select().from(backtests).where(eq(backtests.id, idSchema.parse(id)))
      if (!job) throw createError({ statusCode: 404, statusMessage: 'Backtest não encontrado.' })
      if (path[2] === 'export') {
        if (getQuery(event).format === 'csv') {
          setHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
          setHeader(event, 'Content-Disposition', `attachment; filename="operacoes-${id}.csv"`)
          const rows = ['horario_utc,moeda,lado,preco_usdt,quantidade,valor_usdt,taxa_usdt,resultado_usdt,motivo', ...(job.result?.trades ?? []).map(trade => [new Date(trade.time).toISOString(), trade.symbol, trade.side, trade.price, trade.quantity, trade.quote, trade.fee, trade.pnl ?? '', trade.reason].map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))]
          return sendStream(event, Readable.from(['\uFEFF', rows.join('\n')]))
        }
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="backtest-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify(job)]))
      }
      if (path[2] === 'data') {
        const data: Record<string, Candle[]> = {}, start = job.options.start - warmupPeriods(job.definition) * INTERVAL_MS[job.definition.interval]
        for (const symbol of PORTFOLIO_SYMBOLS) data[symbol] = await historicalCandles(symbol, job.definition.interval, start, job.options.end)
        const dataHash = createHash('sha256').update(canonicalDataset(data)).digest('hex')
        setHeader(event, 'Content-Type', 'application/json; charset=utf-8')
        setHeader(event, 'Content-Disposition', `attachment; filename="dados-${id}.json"`)
        return sendStream(event, Readable.from([JSON.stringify({ definition: job.definition, options: job.options, portfolio: PORTFOLIO_SOURCE, dataHash, originalHash: job.result?.dataHash, matchesOriginal: dataHash === job.result?.dataHash, data })]))
      }
      if (job.result) return { ...job, result: { ...job.result, trades: job.result.trades.slice(-5000) }, totalTrades: job.result.trades.length }
      return job
    }
    if (route === 'backtests' && id && path[2] === 'retry' && method === 'POST') {
      await db.update(backtests).set({ status: 'queued', error: null, progress: 0 }).where(and(eq(backtests.id, idSchema.parse(id)), eq(backtests.status, 'failed')))
      background(); return { ok: true }
    }
    if (route === 'experiments' && method === 'POST' && !id) {
      const body = z.object({ name: z.string().trim().min(3).max(90), strategyVersionId: z.uuid(), budget: z.number().min(200).max(1e8) }).parse(await readBody(event))
      if (!environmentAllowsTrading()) throw createError({ statusCode: 409, statusMessage: 'Configure a conexão demo e habilite ALLOW_DEMO_TRADING antes de iniciar.' })
      const result = await withLease('execution', async () => {
        const { account } = await reconcileWallet(), symbols = await exchangeSymbols()
        const minimum = Math.max(5, ...symbols.flatMap(item => item.filters.map(filter => Number(filter.minNotional ?? 0)))) * PORTFOLIO_SYMBOLS.length * 1.01
        if (body.budget < minimum) throw new Error(`O orçamento mínimo para dividir entre as 40 moedas é ${minimum.toFixed(2)} USDT.`)
        const available = new Decimal(account.balances.find(balance => balance.asset === 'USDT')?.free ?? 0)
        const experimentId = randomUUID()
        await db.transaction(async tx => {
          await tx.execute(sql`SELECT id FROM settings WHERE id='main' FOR UPDATE`)
          const [version] = await tx.select().from(strategyVersions).where(eq(strategyVersions.id, body.strategyVersionId))
          if (!version) throw new Error('Estratégia não encontrada.')
          const active = await tx.select({ id: experiments.id }).from(experiments).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
          if (active.length >= 5) throw new Error('O limite inicial é de cinco experimentos demo abertos.')
          const [reserved] = await tx.select({ cash: sql<string>`coalesce(sum(${positions.cash}),0)` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
          if (new Decimal(body.budget).gt(available.minus(reserved?.cash ?? 0))) throw new Error('O saldo USDT livre, descontadas as reservas dos outros experimentos, é insuficiente.')
          await tx.insert(experiments).values({ id: experimentId, name: body.name, strategyVersionId: version.id, budget: String(body.budget) })
          const allocation = new Decimal(body.budget).div(40).toFixed(18, Decimal.ROUND_DOWN)
          await tx.insert(positions).values(PORTFOLIO_SYMBOLS.map(symbol => ({ experimentId, symbol, cash: allocation, initialCash: allocation })))
        })
        return { id: experimentId }
      })
      if (!result) throw createError({ statusCode: 409, statusMessage: 'O motor está processando outro lote. Tente novamente em alguns instantes.' })
      background(); return result
    }
    if (route === 'experiments' && id && path[2] === 'action' && method === 'POST') {
      const { action } = z.object({ action: z.enum(['pause', 'resume', 'close']) }).parse(await readBody(event))
      const experimentId = idSchema.parse(id)
      const [current] = await db.select().from(experiments).where(eq(experiments.id, experimentId))
      if (!current || current.status === 'closed') throw createError({ statusCode: 409, statusMessage: 'Este experimento já foi encerrado ou não existe.' })
      if (current.status === 'blocked' && action !== 'close') { await reconcileWallet(); throw createError({ statusCode: 409, statusMessage: 'Revise a divergência registrada antes de retomar este experimento.' }) }
      await db.update(experiments).set({ status: action === 'pause' ? 'paused' : action === 'resume' ? 'active' : 'closing', reason: action === 'pause' ? 'Novas entradas pausadas; saídas pelas regras continuam.' : null }).where(eq(experiments.id, experimentId))
      await logEvent('experiment', `${current.name}: ${action}.`)
      background(); return { ok: true }
    }
    if (route === 'orders' && id === 'manual' && method === 'POST') {
      const body = z.object({ experimentId: z.uuid(), requestId: z.uuid(), symbol: z.string().refine(isPortfolioSymbol), side: z.enum(['BUY', 'SELL']) }).parse(await readBody(event))
      const result = await withLease('execution', async () => {
        await reconcilePending()
        await reconcileWallet()
        const price = (await marketTickers()).find(item => item.symbol === body.symbol)?.price
        if (!price) throw new Error('Preço de referência indisponível.')
        const intent = await createIntent({ ...body, price, dedupeKey: `manual:${body.requestId}`, reason: 'Intervenção manual solicitada pelo administrador.', source: 'MANUAL' })
        await db.update(experiments).set({ manualInterventions: sql`(SELECT count(*)::integer FROM orders WHERE experiment_id=${body.experimentId} AND source='MANUAL')` }).where(eq(experiments.id, body.experimentId))
        return intent
      })
      if (!result) throw createError({ statusCode: 409, statusMessage: 'O motor está em processamento. Aguarde antes de enviar a ordem.' })
      return result
    }
    if (route === 'connection' && method === 'POST') { await requireAdmin(event); const account = await verifyAccount(); return { ok: true, canTrade: account.canTrade, balances: account.balances.filter(balance => new Decimal(balance.free).plus(balance.locked).gt(0)) } }
    if (route === 'settings' && method === 'POST') {
      const { tradingEnabled } = z.object({ tradingEnabled: z.boolean() }).parse(await readBody(event))
      if (tradingEnabled) { if (!environmentAllowsTrading()) throw new Error('O ambiente não permite envios. Configure ALLOW_DEMO_TRADING=true.'); await reconcileWallet() }
      await db.update(settings).set({ tradingEnabled }).where(eq(settings.id, 'main'))
      await logEvent('control', tradingEnabled ? 'Envio de ordens demo habilitado.' : 'Envio de ordens demo suspenso pelo controle geral.')
      return { ok: true }
    }
    if (route === 'worker' && method === 'POST') { background(); return { accepted: true } }
    if (route === 'invites' && method === 'GET') {
      await requireAdmin(event)
      return db.select({
        id: invites.id, name: invites.name, email: invites.email, role: invites.role,
        expiresAt: invites.expiresAt, redeemedAt: invites.redeemedAt, revokedAt: invites.revokedAt,
      }).from(invites).orderBy(desc(invites.createdAt)).limit(100)
    }
    if (route === 'invites' && method === 'POST' && !id) {
      const { name, email, role, days } = z.object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().toLowerCase().pipe(z.email({ error: 'Informe o e-mail da Conta do Google.' }).max(320)),
        role: z.enum(invites.role.enumValues).default('viewer'),
        days: z.number().int().min(1).max(30).default(7),
      }).parse(await readBody(event))
      const token = randomBytes(32).toString('base64url'), inviteId = randomUUID()
      await db.insert(invites).values({ id: inviteId, name, email, role, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + days * 86400000) })
      return { id: inviteId, path: `/convite?token=${token}` }
    }
    if (route === 'invites' && id && path[2] === 'revoke' && method === 'POST') { await db.update(invites).set({ revokedAt: new Date() }).where(eq(invites.id, idSchema.parse(id))); return { ok: true } }
    if (route === 'storage' && method === 'GET') { await requireAdmin(event); const result = await db.execute(sql`SELECT pg_database_size(current_database())::bigint AS bytes`); return { bytes: Number(result.rows[0]?.bytes ?? 0), freeLimitBytes: 1073741824 } }
    if (route === 'scheduler' && method === 'GET') { await requireAdmin(event); return { url: `${getRequestURL(event).origin}/api/cron`, authorization: `Bearer ${process.env.CRON_SECRET ?? ''}`, schedule: '1,16,31,46 * * * *', timezone: 'UTC', method: 'POST' } }
    if (route === 'snapshots' && method === 'GET') { const experimentId = z.uuid().parse(getQuery(event).experimentId); return db.select().from(snapshots).where(eq(snapshots.experimentId, experimentId)).orderBy(asc(snapshots.time)).limit(10000) }
    throw createError({ statusCode: 404, statusMessage: 'Recurso não encontrado.' })
  } catch (error) {
    if (error instanceof ZodError) throw createError({ statusCode: 400, statusMessage: error.issues[0]?.message ?? 'Dados inválidos.' })
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createError({ statusCode: 400, statusMessage: error instanceof Error ? error.message.slice(0, 600) : 'Não foi possível concluir a operação.' })
  }
})
