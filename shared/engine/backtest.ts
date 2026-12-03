import Decimal from 'decimal.js'
import type { BacktestOptions, BacktestResult, Candle, EquityPoint, StrategyDefinition, Trade } from '../types/lab'
import { compileStrategy } from './indicators'

export const ENGINE_VERSION = '1.0.0'
export function runBacktest(definition: StrategyDefinition, options: BacktestOptions, datasets: Record<string, Candle[]>): BacktestResult {
  const symbols = Object.keys(datasets).sort()
  if (!symbols.length) throw new Error('O backtest precisa de pelo menos uma moeda.')
  const allocation = new Decimal(options.initialCapital).div(symbols.length)
  const trades: Trade[] = [], equityByTime = new Map<number, { symbol: string; equity: number; benchmark: number }[]>()
  const coverage: BacktestResult['coverage'] = []
  let totalFees = new Decimal(0)
  for (const symbol of symbols) {
    const candles = datasets[symbol]!.filter(c => c.closeTime <= options.endTime).sort((a, b) => a.openTime - b.openTime)
    const candlesInPeriod = candles.filter(c => c.openTime >= options.startTime)
    coverage.push({ symbol, candleCount: candlesInPeriod.length, firstTime: candlesInPeriod[0]?.openTime ?? null, lastTime: candlesInPeriod.at(-1)?.closeTime ?? null, warning: candlesInPeriod.length < 2 ? 'Histórico insuficiente no período.' : candlesInPeriod[0]!.openTime > options.startTime + 86400000 ? 'Listagem ou início de dados posterior ao início do teste.' : null })
    const evaluate = compileStrategy(candles, definition)
    let cash = allocation, quantity = new Decimal(0), cost = new Decimal(0), benchmarkQuantity: Decimal | null = null
    for (let i = 0; i < candles.length; i++) {
      const candle = candles[i]!
      if (candle.openTime < options.startTime) continue
      if (benchmarkQuantity === null) benchmarkQuantity = allocation.div(1 + options.feeRate).div(candle.open * (1 + options.slippageRate))
      // A decisão usa só o candle ANTERIOR, já fechado. Uma lacuna nos dados não gera execução retroativa.
      const previous = candles[i - 1]
      if (previous && previous.closeTime + 1 === candle.openTime) {
        const evaluation = evaluate(i - 1, quantity.gt(0))
        if (evaluation.decision === 'BUY' && cash.gt(0)) {
          const price = candle.open * (1 + options.slippageRate), quoteAmount = cash.div(1 + options.feeRate), fee = quoteAmount.mul(options.feeRate)
          quantity = quoteAmount.div(price); cost = quoteAmount.plus(fee); cash = cash.minus(cost)
          totalFees = totalFees.plus(fee)
          trades.push({ id: `${symbol}-${candle.openTime}-BUY`, symbol, side: 'BUY', time: candle.openTime, price, quantity: quantity.toNumber(), quoteAmount: quoteAmount.toNumber(), fee: fee.toNumber(), pnl: null, reason: evaluation.reason, status: 'FILLED', source: 'BACKTEST' })
        } else if (evaluation.decision === 'SELL' && quantity.gt(0)) {
          const price = candle.open * (1 - options.slippageRate), quoteAmount = quantity.mul(price), fee = quoteAmount.mul(options.feeRate), proceeds = quoteAmount.minus(fee)
          totalFees = totalFees.plus(fee)
          trades.push({ id: `${symbol}-${candle.openTime}-SELL`, symbol, side: 'SELL', time: candle.openTime, price, quantity: quantity.toNumber(), quoteAmount: quoteAmount.toNumber(), fee: fee.toNumber(), pnl: proceeds.minus(cost).toNumber(), reason: evaluation.reason, status: 'FILLED', source: 'BACKTEST' })
          cash = cash.plus(proceeds); quantity = new Decimal(0); cost = new Decimal(0)
        }
      }
      const values = equityByTime.get(candle.closeTime) ?? []
      values.push({ symbol, equity: cash.plus(quantity.mul(candle.close)).toNumber(), benchmark: benchmarkQuantity.mul(candle.close).toNumber() })
      equityByTime.set(candle.closeTime, values)
    }
  }
  const latestBySymbol = new Map(symbols.map(symbol => [symbol, { equity: allocation.toNumber(), benchmark: allocation.toNumber() }]))
  const equityCurve: EquityPoint[] = [{ time: options.startTime, equity: options.initialCapital, benchmark: options.initialCapital, drawdown: 0 }]
  let peak = options.initialCapital, maxDrawdown = 0
  for (const [time, values] of [...equityByTime.entries()].sort((a, b) => a[0] - b[0])) {
    values.forEach(value => latestBySymbol.set(value.symbol, value))
    const total = [...latestBySymbol.values()].reduce((sum, value) => sum + value.equity, 0)
    const benchmark = [...latestBySymbol.values()].reduce((sum, value) => sum + value.benchmark, 0)
    peak = Math.max(peak, total)
    const drawdown = peak > 0 ? (total / peak - 1) * 100 : 0
    maxDrawdown = Math.min(maxDrawdown, drawdown)
    equityCurve.push({ time, equity: total, benchmark, drawdown })
  }
  const sells = trades.filter(trade => trade.side === 'SELL'), wins = sells.filter(trade => trade.pnl! > 0)
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl!, 0), grossLoss = sells.filter(trade => trade.pnl! < 0).reduce((sum, trade) => sum - trade.pnl!, 0)
  const last = equityCurve.at(-1)!
  return { initialCapital: options.initialCapital, finalEquity: last.equity, netPnl: last.equity - options.initialCapital, returnPercent: (last.equity / options.initialCapital - 1) * 100, benchmarkReturnPercent: (last.benchmark / options.initialCapital - 1) * 100, maxDrawdownPercent: Math.abs(maxDrawdown), winRate: sells.length ? wins.length / sells.length * 100 : null, profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null, closedTradeCount: sells.length, totalFees: totalFees.toNumber(), trades: trades.sort((a, b) => a.time - b.time || a.symbol.localeCompare(b.symbol)), equityCurve, coverage, engineVersion: ENGINE_VERSION, generatedAt: new Date().toISOString() }
}
