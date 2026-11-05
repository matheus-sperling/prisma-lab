import Decimal from 'decimal.js'
import type { BacktestOptions, BacktestResult, Candle, EquityPoint, StrategyDefinition, Trade } from '../types/lab'
import { compileStrategy } from './indicators'

export const ENGINE_VERSION = '1.0.0'
export function runBacktest(definition: StrategyDefinition, options: BacktestOptions, datasets: Record<string, Candle[]>): BacktestResult {
  const symbols = Object.keys(datasets).sort()
  if (!symbols.length) throw new Error('O backtest precisa de pelo menos uma moeda.')
  const allocation = new Decimal(options.initialCapital).div(symbols.length)
  const trades: Trade[] = [], curves = new Map<number, { symbol: string; equity: number; benchmark: number }[]>()
  const coverage: BacktestResult['coverage'] = []
  let totalFees = new Decimal(0)
  for (const symbol of symbols) {
    const candles = datasets[symbol]!.filter(c => c.closeTime <= options.end).sort((a, b) => a.openTime - b.openTime)
    const inRange = candles.filter(c => c.openTime >= options.start)
    coverage.push({ symbol, candles: inRange.length, first: inRange[0]?.openTime ?? null, last: inRange.at(-1)?.closeTime ?? null, warning: inRange.length < 2 ? 'Histórico insuficiente no período.' : inRange[0]!.openTime > options.start + 86400000 ? 'Listagem ou início de dados posterior ao início do teste.' : null })
    const evaluate = compileStrategy(candles, definition)
    let cash = allocation, quantity = new Decimal(0), basis = new Decimal(0), benchmarkQuantity: Decimal | null = null
    for (let i = 0; i < candles.length; i++) {
      const candle = candles[i]!
      if (candle.openTime < options.start) continue
      if (benchmarkQuantity === null) benchmarkQuantity = allocation.div(1 + options.feeRate).div(candle.open * (1 + options.slippageRate))
      // The decision uses only the PREVIOUS, fully closed candle. A gap cannot produce a retroactive fill.
      const previous = candles[i - 1]
      if (previous && previous.closeTime + 1 === candle.openTime) {
        const evaluation = evaluate(i - 1, quantity.gt(0))
        if (evaluation.decision === 'BUY' && cash.gt(0)) {
          const price = candle.open * (1 + options.slippageRate), quote = cash.div(1 + options.feeRate), fee = quote.mul(options.feeRate)
          quantity = quote.div(price); basis = quote.plus(fee); cash = cash.minus(basis)
          totalFees = totalFees.plus(fee)
          trades.push({ id: `${symbol}-${candle.openTime}-BUY`, symbol, side: 'BUY', time: candle.openTime, price, quantity: quantity.toNumber(), quote: quote.toNumber(), fee: fee.toNumber(), pnl: null, reason: evaluation.reason, status: 'FILLED', source: 'BACKTEST' })
        } else if (evaluation.decision === 'SELL' && quantity.gt(0)) {
          const price = candle.open * (1 - options.slippageRate), quote = quantity.mul(price), fee = quote.mul(options.feeRate), proceeds = quote.minus(fee)
          totalFees = totalFees.plus(fee)
          trades.push({ id: `${symbol}-${candle.openTime}-SELL`, symbol, side: 'SELL', time: candle.openTime, price, quantity: quantity.toNumber(), quote: quote.toNumber(), fee: fee.toNumber(), pnl: proceeds.minus(basis).toNumber(), reason: evaluation.reason, status: 'FILLED', source: 'BACKTEST' })
          cash = cash.plus(proceeds); quantity = new Decimal(0); basis = new Decimal(0)
        }
      }
      const values = curves.get(candle.closeTime) ?? []
      values.push({ symbol, equity: cash.plus(quantity.mul(candle.close)).toNumber(), benchmark: benchmarkQuantity.mul(candle.close).toNumber() })
      curves.set(candle.closeTime, values)
    }
  }
  const latest = new Map(symbols.map(symbol => [symbol, { equity: allocation.toNumber(), benchmark: allocation.toNumber() }]))
  const equity: EquityPoint[] = [{ time: options.start, equity: options.initialCapital, benchmark: options.initialCapital, drawdown: 0 }]
  let peak = options.initialCapital, maxDrawdown = 0
  for (const [time, values] of [...curves.entries()].sort((a, b) => a[0] - b[0])) {
    values.forEach(value => latest.set(value.symbol, value))
    const total = [...latest.values()].reduce((sum, value) => sum + value.equity, 0)
    const benchmark = [...latest.values()].reduce((sum, value) => sum + value.benchmark, 0)
    peak = Math.max(peak, total)
    const drawdown = peak > 0 ? (total / peak - 1) * 100 : 0
    maxDrawdown = Math.min(maxDrawdown, drawdown)
    equity.push({ time, equity: total, benchmark, drawdown })
  }
  const sells = trades.filter(trade => trade.side === 'SELL'), wins = sells.filter(trade => trade.pnl! > 0)
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl!, 0), grossLoss = sells.filter(trade => trade.pnl! < 0).reduce((sum, trade) => sum - trade.pnl!, 0)
  const last = equity.at(-1)!
  return { initialCapital: options.initialCapital, finalEquity: last.equity, netPnl: last.equity - options.initialCapital, returnPct: (last.equity / options.initialCapital - 1) * 100, benchmarkReturnPct: (last.benchmark / options.initialCapital - 1) * 100, maxDrawdownPct: Math.abs(maxDrawdown), winRate: sells.length ? wins.length / sells.length * 100 : null, profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null, closedTrades: sells.length, totalFees: totalFees.toNumber(), trades: trades.sort((a, b) => a.time - b.time || a.symbol.localeCompare(b.symbol)), equity, coverage, engineVersion: ENGINE_VERSION, generatedAt: new Date().toISOString() }
}
