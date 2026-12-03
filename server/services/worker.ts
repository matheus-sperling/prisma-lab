import { createHash, randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm'
import { getDatabase } from '../database'
import { auditLog, backtests, experiments, orders, positions, settings, signals, snapshots, strategyVersions } from '../database/schema'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'
import { INTERVAL_MS, type Candle } from '../../shared/types/lab'
import { compileStrategy, getWarmupPeriods } from '../../shared/engine/indicators'
import { runBacktest } from '../../shared/engine/backtest'
import { composeCanonicalDataset } from '../../shared/engine/data-hash'
import { getMarketCandles, getMarketTickers, getBrokerSymbols } from './binance'
import { getHistoricalCandles, clearMarketCache } from './market'
import { createIntent, hasDemoCredentials, isTradingAllowedHere, logEvent, PENDING_STATUSES, reconcilePendingOrders, reconcilePortfolio } from './broker'
import { withLease } from './lease'

async function processBacktest(deadline: number) {
  const database = getDatabase()
  const [backtest] = await database.select().from(backtests).where(inArray(backtests.status, ['queued', 'running'])).orderBy(asc(backtests.createdAt)).limit(1)
  if (!backtest) return
  await database.update(backtests).set({ status: 'running', error: null }).where(eq(backtests.id, backtest.id))
  try {
    const data: Record<string, Candle[]> = {}
    const start = backtest.options.startTime - getWarmupPeriods(backtest.definition) * INTERVAL_MS[backtest.definition.interval]
    for (let i = 0; i < PORTFOLIO_SYMBOLS.length; i++) {
      if (Date.now() > deadline - 20000) return // As páginas em cache e o registro de progresso deixam a próxima rodada continuar daqui.
      const symbol = PORTFOLIO_SYMBOLS[i]!
      data[symbol] = await getHistoricalCandles(symbol, backtest.definition.interval, start, backtest.options.endTime)
      await database.update(backtests).set({ progress: Math.round((i + 1) / PORTFOLIO_SYMBOLS.length * 90) }).where(eq(backtests.id, backtest.id))
    }
    const result = runBacktest(backtest.definition, backtest.options, data)
    result.dataHash = createHash('sha256').update(composeCanonicalDataset(data)).digest('hex')
    await database.update(backtests).set({ status: 'completed', progress: 100, result, completedAt: new Date() }).where(eq(backtests.id, backtest.id))
    await logEvent('backtest', `Backtest concluído: ${backtest.definition.name}, ${backtest.definition.interval}.`)
  } catch (error) {
    await database.update(backtests).set({ status: 'failed', error: error instanceof Error ? error.message.slice(0, 600) : 'Falha ao processar o teste.' }).where(eq(backtests.id, backtest.id))
  }
}
export async function runWorker() {
  return withLease('execution', async () => {
    const database = getDatabase(), deadline = Date.now() + 235000
    let lastWorkerError: string | null = null
    try {
      if (hasDemoCredentials()) await reconcilePendingOrders()
      const activeExperiments = await database.select({ experiment: experiments, version: strategyVersions }).from(experiments).innerJoin(strategyVersions, eq(experiments.strategyVersionId, strategyVersions.id)).where(inArray(experiments.status, ['active', 'paused', 'closing']))
      if (activeExperiments.length && hasDemoCredentials()) {
        await reconcilePortfolio()
        const [setting] = await database.select().from(settings).where(eq(settings.id, 'main'))
        const tickers = await getMarketTickers(), prices = new Map(tickers.map(ticker => [ticker.symbol, ticker.price]))
        const isAllowed = isTradingAllowedHere() && !!setting?.isTradingEnabled
        const candlesByKey = new Map<string, Promise<Candle[]>>()
        const brokerSymbols = await getBrokerSymbols()
        for (const { experiment, version } of activeExperiments) {
          const balances = await database.select().from(positions).where(eq(positions.experimentId, experiment.id))
          for (const balance of balances) {
            if (Date.now() > deadline - 20000) break
            const price = prices.get(balance.symbol) ?? Number(balance.markPrice)
            if (price > 0) await database.update(positions).set({ markPrice: String(price) }).where(and(eq(positions.experimentId, experiment.id), eq(positions.symbol, balance.symbol)))
            if (!isAllowed) continue
            try {
              if (experiment.status === 'closing') {
                const symbolInfo = brokerSymbols.find(item => item.symbol === balance.symbol)
                const minimum = Math.max(0, ...(symbolInfo?.filters.filter(filter => ['NOTIONAL', 'MIN_NOTIONAL'].includes(filter.filterType)).map(filter => Number(filter.minNotional ?? 0)) ?? []))
                if (new Decimal(balance.quantity).mul(price).gte(Math.max(minimum, 0.01))) await createIntent({ experimentId: experiment.id, symbol: balance.symbol, side: 'SELL', price, deduplicationKey: `close:${experiment.id}:${balance.symbol}:${balance.quantity}`, reason: 'Encerramento solicitado no laboratório.', source: 'CLOSE' })
                continue
              }
              const key = `${balance.symbol}:${version.definition.interval}`
              if (!candlesByKey.has(key)) candlesByKey.set(key, getMarketCandles(balance.symbol, version.definition.interval, { limit: Math.min(1000, getWarmupPeriods(version.definition) + 5) }))
              const candles = (await candlesByKey.get(key)!).filter(candle => candle.closeTime < Date.now())
              const last = candles.at(-1)
              if (!last || last.closeTime <= balance.lastCandleTime) continue
              const evaluation = compileStrategy(candles, version.definition)(candles.length - 1, new Decimal(balance.quantity).gt(0))
              const isLate = Date.now() - last.closeTime > 15 * 60000
              const decision = isLate || (experiment.status === 'paused' && evaluation.decision === 'BUY') ? 'HOLD' : evaluation.decision
              const reason = isLate ? 'Vela fora da janela de 15 minutos. Sinal registrado sem abrir uma operação atrasada.' : evaluation.reason
              await database.insert(signals).values({ id: randomUUID(), experimentId: experiment.id, symbol: balance.symbol, candleTime: last.closeTime, decision, reason, values: evaluation.values }).onConflictDoNothing()
              if (decision !== 'HOLD') await createIntent({ experimentId: experiment.id, symbol: balance.symbol, side: decision, price, deduplicationKey: `${experiment.id}:${balance.symbol}:${last.closeTime}:${decision}`, reason })
              await database.update(positions).set({ lastCandleTime: last.closeTime }).where(and(eq(positions.experimentId, experiment.id), eq(positions.symbol, balance.symbol)))
            } catch (error) {
              const reason = error instanceof Error ? error.message : 'Falha ao avaliar a moeda.'
              await logEvent('execution', `${experiment.name} / ${balance.symbol}: ${reason}`, 'warning')
              lastWorkerError = reason
            }
          }
          await database.update(experiments).set({ lastProcessedAt: new Date() }).where(eq(experiments.id, experiment.id))
          if (experiment.status === 'closing') {
            const remaining = await database.select().from(positions).where(eq(positions.experimentId, experiment.id))
            const pending = await database.select({ id: orders.id }).from(orders).where(and(eq(orders.experimentId, experiment.id), inArray(orders.status, PENDING_STATUSES)))
            const isTradable = remaining.some(balance => { const symbolInfo = brokerSymbols.find(item => item.symbol === balance.symbol); const minimum = Math.max(0.01, ...(symbolInfo?.filters.map(filter => Number(filter.minNotional ?? 0)) ?? [])); return new Decimal(balance.quantity).mul(prices.get(balance.symbol) ?? 0).gte(minimum) })
            if (!isTradable && !pending.length) await database.update(experiments).set({ status: 'closed', closedAt: new Date(), reason: remaining.some(balance => new Decimal(balance.quantity).gt(0)) ? 'Encerrado com resíduos abaixo do valor mínimo de negociação.' : 'Todas as posições foram encerradas.' }).where(eq(experiments.id, experiment.id))
          }
          const [summary] = await database.select({ cash: sql<string>`sum(${positions.cash})`, equity: sql<string>`sum(${positions.cash}+${positions.quantity}*${positions.markPrice})`, realizedPnl: sql<string>`sum(${positions.realizedPnl})` }).from(positions).where(eq(positions.experimentId, experiment.id))
          if (summary?.equity) await database.insert(snapshots).values({ experimentId: experiment.id, time: Math.floor(Date.now() / 900000) * 900000, ...summary }).onConflictDoNothing()
        }
      }
    } catch (error) { lastWorkerError = error instanceof Error ? error.message.slice(0, 600) : 'Falha no processamento demo.' }
    if (Date.now() < deadline - 20000) await processBacktest(deadline)
    await database.update(settings).set({ lastWorkerAt: new Date(), lastWorkerError }).where(eq(settings.id, 'main'))
    await database.delete(signals).where(and(lt(signals.createdAt, new Date(Date.now() - 30 * 86400000)), eq(signals.decision, 'HOLD')))
    await database.delete(auditLog).where(lt(auditLog.createdAt, new Date(Date.now() - 30 * 86400000)))
    await clearMarketCache()
    return { ok: !lastWorkerError, error: lastWorkerError }
  })
}
