import type { Candle, SeriesOperand, RuleNode, StrategyDefinition, Evaluation, Operand } from '../types/lab'

export type Values = (number | undefined)[]
export function sma(input: Values, period: number): Values {
  const output: Values = Array(input.length)
  let sum = 0, count = 0
  for (let i = 0; i < input.length; i++) {
    const value = input[i]
    if (value !== undefined) { sum += value; count++ }
    if (i >= period) { const previous = input[i - period]; if (previous !== undefined) { sum -= previous; count-- } }
    if (count === period) output[i] = sum / period
  }
  return output
}
export function ema(input: Values, period: number): Values {
  const output: Values = Array(input.length)
  let seed: number[] = [], previous: number | undefined
  for (let i = 0; i < input.length; i++) {
    const value = input[i]
    if (value === undefined) { seed = []; previous = undefined; continue }
    if (previous === undefined) {
      seed.push(value)
      if (seed.length === period) previous = seed.reduce((a, b) => a + b, 0) / period
    } else previous = value * (2 / (period + 1)) + previous * (1 - 2 / (period + 1))
    if (previous !== undefined) output[i] = previous
  }
  return output
}
export function rsi(input: number[], period: number): Values {
  const output: Values = Array(input.length)
  let gain = 0, loss = 0
  for (let i = 1; i < input.length; i++) {
    const delta = input[i]! - input[i - 1]!
    if (i <= period) { gain += Math.max(0, delta) / period; loss += Math.max(0, -delta) / period }
    else { gain = (gain * (period - 1) + Math.max(0, delta)) / period; loss = (loss * (period - 1) + Math.max(0, -delta)) / period }
    if (i >= period) output[i] = gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
  }
  return output
}
export function atr(candles: Candle[], period: number): Values {
  const output: Values = Array(candles.length)
  let value = 0
  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i]!, previous = candles[i - 1]?.close ?? candle.open
    const trueRange = Math.max(candle.high - candle.low, Math.abs(candle.high - previous), Math.abs(candle.low - previous))
    if (i < period) value += trueRange / period
    else value = (value * (period - 1) + trueRange) / period
    if (i >= period - 1) output[i] = value
  }
  return output
}
export function computeSeries(candles: Candle[], seriesOperand: SeriesOperand): Values {
  const closePrices = candles.map(c => c.close)
  if (seriesOperand.series === 'close') return closePrices
  if (seriesOperand.series === 'volume') return candles.map(c => c.volume)
  if (seriesOperand.series === 'sma') return sma(closePrices, seriesOperand.period)
  if (seriesOperand.series === 'ema') return ema(closePrices, seriesOperand.period)
  if (seriesOperand.series === 'rsi') return rsi(closePrices, seriesOperand.period)
  if (seriesOperand.series === 'atr') return atr(candles, seriesOperand.period)
  if (seriesOperand.series.startsWith('macd')) {
    const fastEma = ema(closePrices, seriesOperand.fastPeriod), slowEma = ema(closePrices, seriesOperand.slowPeriod)
    const macdLine = fastEma.map((v, i) => v !== undefined && slowEma[i] !== undefined ? v - slowEma[i]! : undefined)
    if (seriesOperand.series === 'macd') return macdLine
    const signalLine = ema(macdLine, seriesOperand.signalPeriod)
    return seriesOperand.series === 'macdSignal' ? signalLine : macdLine.map((v, i) => v !== undefined && signalLine[i] !== undefined ? v - signalLine[i]! : undefined)
  }
  const average = sma(closePrices, seriesOperand.period)
  if (seriesOperand.series === 'bollingerMiddle') return average
  return average.map((value, i) => {
    if (value === undefined) return undefined
    const variance = closePrices.slice(i - seriesOperand.period + 1, i + 1).reduce((sum, x) => sum + (x - value) ** 2, 0) / seriesOperand.period
    return value + (seriesOperand.series === 'bollingerUpper' ? 1 : -1) * seriesOperand.deviation * Math.sqrt(variance)
  })
}
export const composeSeriesKey = (seriesOperand: SeriesOperand) => JSON.stringify(seriesOperand)
export function getStrategySeries(definition: StrategyDefinition): SeriesOperand[] {
  const seriesOperands = new Map<string, SeriesOperand>()
  const visit = (node: RuleNode) => { if (node.type === 'group') node.children.forEach(visit); else { seriesOperands.set(composeSeriesKey(node.left), node.left); if (node.right.type === 'series') seriesOperands.set(composeSeriesKey(node.right), node.right) } }
  visit(definition.entry); visit(definition.exit)
  return [...seriesOperands.values()]
}
export function getWarmupPeriods(definition: StrategyDefinition): number {
  return Math.max(3, ...getStrategySeries(definition).map(seriesOperand => seriesOperand.series.startsWith('macd') ? seriesOperand.slowPeriod + seriesOperand.signalPeriod + 2 : ['close', 'volume'].includes(seriesOperand.series) ? 2 : seriesOperand.period + 2))
}
export function compileStrategy(candles: Candle[], definition: StrategyDefinition) {
  const seriesOperands = getStrategySeries(definition)
  const cache = new Map(seriesOperands.map(seriesOperand => [composeSeriesKey(seriesOperand), computeSeries(candles, seriesOperand)]))
  const read = (operand: Operand, i: number): number | undefined => operand.type === 'constant' ? operand.value : cache.get(composeSeriesKey(operand))?.[i]
  const evaluate = (node: RuleNode, i: number): boolean => {
    if (node.type === 'group') return node.logic === 'AND' ? node.children.every(child => evaluate(child, i)) : node.children.some(child => evaluate(child, i))
    const left = read(node.left, i), right = read(node.right, i)
    if (left === undefined || right === undefined) return false
    if (node.operator === 'greaterThan') return left > right
    if (node.operator === 'lessThan') return left < right
    if (node.operator === 'greaterOrEqual') return left >= right
    if (node.operator === 'lessOrEqual') return left <= right
    const previousLeft = read(node.left, i - 1), previousRight = read(node.right, i - 1)
    if (previousLeft === undefined || previousRight === undefined) return false
    return node.operator === 'crossesAbove' ? previousLeft <= previousRight && left > right : previousLeft >= previousRight && left < right
  }
  return (index: number, hasPosition: boolean): Evaluation => {
    const values = Object.fromEntries(seriesOperands.map(seriesOperand => [`${seriesOperand.series}(${seriesOperand.series.startsWith('macd') ? `${seriesOperand.fastPeriod},${seriesOperand.slowPeriod},${seriesOperand.signalPeriod}` : seriesOperand.period})`, cache.get(composeSeriesKey(seriesOperand))?.[index] ?? null]))
    if (Object.values(values).some(value => value === null)) return { decision: 'HOLD', reason: 'Aguardando aquecimento dos indicadores.', values }
    if (evaluate(definition.exit, index)) return { decision: hasPosition ? 'SELL' : 'HOLD', reason: hasPosition ? 'Condições de saída atendidas.' : 'Condições de saída ativas; permanece em caixa.', values }
    if (evaluate(definition.entry, index)) return { decision: hasPosition ? 'HOLD' : 'BUY', reason: hasPosition ? 'Posição já aberta neste experimento.' : 'Condições de entrada atendidas.', values }
    return { decision: 'HOLD', reason: 'Nenhuma condição de operação atendida.', values }
  }
}
