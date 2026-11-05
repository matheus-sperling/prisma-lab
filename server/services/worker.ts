import { createHash, randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { auditLog, backtests, experiments, orders, positions, settings, signals, snapshots, strategyVersions } from '../db/schema'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'
import { INTERVAL_MS, type Candle, type Interval } from '../../shared/types/lab'
import { compileStrategy, warmupPeriods } from '../../shared/engine/indicators'
import { runBacktest } from '../../shared/engine/backtest'
import { canonicalDataset } from '../../shared/engine/data-hash'
import { marketCandles, marketTickers, exchangeSymbols } from './binance'
import { historicalCandles, cleanupMarketCache } from './market'
import { createIntent, demoCredentialsReady, environmentAllowsTrading, logEvent, PENDING_STATUSES, reconcilePending, reconcileWallet } from './broker'
import { withLease } from './lease'

async function processBacktest(deadline: number) {
  const db = getDb()
  const [job] = await db.select().from(backtests).where(inArray(backtests.status, ['queued', 'running'])).orderBy(asc(backtests.createdAt)).limit(1)
  if (!job) return
  await db.update(backtests).set({ status: 'running', error: null }).where(eq(backtests.id, job.id))
  try {
    const data: Record<string, Candle[]> = {}
    const start = job.options.start - warmupPeriods(job.definition) * INTERVAL_MS[job.definition.interval]
    for (let i = 0; i < PORTFOLIO_SYMBOLS.length; i++) {
      if (Date.now() > deadline - 20000) return // Cached pages and the journal make the next tick resumable.
      const symbol = PORTFOLIO_SYMBOLS[i]!
      data[symbol] = await historicalCandles(symbol, job.definition.interval, start, job.options.end)
      await db.update(backtests).set({ progress: Math.round((i + 1) / PORTFOLIO_SYMBOLS.length * 90) }).where(eq(backtests.id, job.id))
    }
    const result = runBacktest(job.definition, job.options, data)
    result.dataHash = createHash('sha256').update(canonicalDataset(data)).digest('hex')
    await db.update(backtests).set({ status: 'completed', progress: 100, result, completedAt: new Date() }).where(eq(backtests.id, job.id))
    await logEvent('backtest', `Backtest concluído: ${job.definition.name}, ${job.definition.interval}.`)
  } catch (error) {
    await db.update(backtests).set({ status: 'failed', error: error instanceof Error ? error.message.slice(0, 600) : 'Falha ao processar o teste.' }).where(eq(backtests.id, job.id))
  }
}
export async function runWorker() {
  return withLease('execution', async () => {
    const db = getDb(), deadline = Date.now() + 235000
    let workerError: string | null = null
    try {
      if (demoCredentialsReady()) await reconcilePending()
      const active = await db.select({ experiment: experiments, version: strategyVersions }).from(experiments).innerJoin(strategyVersions, eq(experiments.strategyVersionId, strategyVersions.id)).where(inArray(experiments.status, ['active', 'paused', 'closing']))
      if (active.length && demoCredentialsReady()) {
        await reconcileWallet()
        const [config] = await db.select().from(settings).where(eq(settings.id, 'main'))
        const tickers = await marketTickers(), prices = new Map(tickers.map(ticker => [ticker.symbol, ticker.price]))
        const allowed = environmentAllowsTrading() && !!config?.tradingEnabled
        const cache = new Map<string, Promise<Candle[]>>()
        const exchange = await exchangeSymbols()
        for (const { experiment, version } of active) {
          const buckets = await db.select().from(positions).where(eq(positions.experimentId, experiment.id))
          for (const bucket of buckets) {
            if (Date.now() > deadline - 20000) break
            const price = prices.get(bucket.symbol) ?? Number(bucket.markPrice)
            if (price > 0) await db.update(positions).set({ markPrice: String(price) }).where(and(eq(positions.experimentId, experiment.id), eq(positions.symbol, bucket.symbol)))
            if (!allowed) continue
            try {
              if (experiment.status === 'closing') {
                const info = exchange.find(item => item.symbol === bucket.symbol)
                const min = Math.max(0, ...(info?.filters.filter(filter => ['NOTIONAL', 'MIN_NOTIONAL'].includes(filter.filterType)).map(filter => Number(filter.minNotional ?? 0)) ?? []))
                if (new Decimal(bucket.quantity).mul(price).gte(Math.max(min, 0.01))) await createIntent({ experimentId: experiment.id, symbol: bucket.symbol, side: 'SELL', price, dedupeKey: `close:${experiment.id}:${bucket.symbol}:${bucket.quantity}`, reason: 'Encerramento solicitado pelo administrador.', source: 'CLOSE' })
                continue
              }
              const key = `${bucket.symbol}:${version.definition.interval}`
              if (!cache.has(key)) cache.set(key, marketCandles(bucket.symbol, version.definition.interval, { limit: Math.min(1000, warmupPeriods(version.definition) + 5) }))
              const candles = (await cache.get(key)!).filter(candle => candle.closeTime < Date.now())
              const last = candles.at(-1)
              if (!last || last.closeTime <= bucket.lastCandleTime) continue
              const evaluation = compileStrategy(candles, version.definition)(candles.length - 1, new Decimal(bucket.quantity).gt(0))
              const stale = Date.now() - last.closeTime > 15 * 60000
              const decision = stale || (experiment.status === 'paused' && evaluation.decision === 'BUY') ? 'HOLD' : evaluation.decision
              const reason = stale ? 'Vela fora da janela de 15 minutos. Sinal registrado sem abrir uma operação atrasada.' : evaluation.reason
              await db.insert(signals).values({ id: randomUUID(), experimentId: experiment.id, symbol: bucket.symbol, candleTime: last.closeTime, decision, reason, values: evaluation.values }).onConflictDoNothing()
              if (decision !== 'HOLD') await createIntent({ experimentId: experiment.id, symbol: bucket.symbol, side: decision, price, dedupeKey: `${experiment.id}:${bucket.symbol}:${last.closeTime}:${decision}`, reason })
              await db.update(positions).set({ lastCandleTime: last.closeTime }).where(and(eq(positions.experimentId, experiment.id), eq(positions.symbol, bucket.symbol)))
            } catch (error) {
              const reason = error instanceof Error ? error.message : 'Falha ao avaliar a moeda.'
              await logEvent('execution', `${experiment.name} / ${bucket.symbol}: ${reason}`, 'warning')
              workerError = reason
            }
          }
          await db.update(experiments).set({ lastProcessedAt: new Date() }).where(eq(experiments.id, experiment.id))
          if (experiment.status === 'closing') {
            const remaining = await db.select().from(positions).where(eq(positions.experimentId, experiment.id))
            const pending = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.experimentId, experiment.id), inArray(orders.status, PENDING_STATUSES)))
            const tradable = remaining.some(bucket => { const info = exchange.find(item => item.symbol === bucket.symbol); const min = Math.max(0.01, ...(info?.filters.map(filter => Number(filter.minNotional ?? 0)) ?? [])); return new Decimal(bucket.quantity).mul(prices.get(bucket.symbol) ?? 0).gte(min) })
            if (!tradable && !pending.length) await db.update(experiments).set({ status: 'closed', closedAt: new Date(), reason: remaining.some(bucket => new Decimal(bucket.quantity).gt(0)) ? 'Encerrado com resíduos abaixo do valor mínimo de negociação.' : 'Todas as posições foram encerradas.' }).where(eq(experiments.id, experiment.id))
          }
          const [summary] = await db.select({ cash: sql<string>`sum(${positions.cash})`, equity: sql<string>`sum(${positions.cash}+${positions.quantity}*${positions.markPrice})`, realizedPnl: sql<string>`sum(${positions.realizedPnl})` }).from(positions).where(eq(positions.experimentId, experiment.id))
          if (summary?.equity) await db.insert(snapshots).values({ experimentId: experiment.id, time: Math.floor(Date.now() / 900000) * 900000, ...summary }).onConflictDoNothing()
        }
      }
    } catch (error) { workerError = error instanceof Error ? error.message.slice(0, 600) : 'Falha no processamento demo.' }
    if (Date.now() < deadline - 20000) await processBacktest(deadline)
    await db.update(settings).set({ lastWorkerAt: new Date(), lastWorkerError: workerError }).where(eq(settings.id, 'main'))
    await db.delete(signals).where(and(lt(signals.createdAt, new Date(Date.now() - 30 * 86400000)), eq(signals.decision, 'HOLD')))
    await db.delete(auditLog).where(lt(auditLog.createdAt, new Date(Date.now() - 30 * 86400000)))
    await cleanupMarketCache()
    return { ok: !workerError, error: workerError }
  })
}
