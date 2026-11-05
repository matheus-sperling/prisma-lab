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
    const range = Math.max(candle.high - candle.low, Math.abs(candle.high - previous), Math.abs(candle.low - previous))
    if (i < period) value += range / period
    else value = (value * (period - 1) + range) / period
    if (i >= period - 1) output[i] = value
  }
  return output
}
export function indicator(candles: Candle[], ref: SeriesOperand): Values {
  const close = candles.map(c => c.close)
  if (ref.series === 'close') return close
  if (ref.series === 'volume') return candles.map(c => c.volume)
  if (ref.series === 'sma') return sma(close, ref.period)
  if (ref.series === 'ema') return ema(close, ref.period)
  if (ref.series === 'rsi') return rsi(close, ref.period)
  if (ref.series === 'atr') return atr(candles, ref.period)
  if (ref.series.startsWith('macd')) {
    const fast = ema(close, ref.fast), slow = ema(close, ref.slow)
    const line = fast.map((v, i) => v !== undefined && slow[i] !== undefined ? v - slow[i]! : undefined)
    if (ref.series === 'macd') return line
    const signal = ema(line, ref.signal)
    return ref.series === 'macdSignal' ? signal : line.map((v, i) => v !== undefined && signal[i] !== undefined ? v - signal[i]! : undefined)
  }
  const middle = sma(close, ref.period)
  if (ref.series === 'bbMiddle') return middle
  return middle.map((value, i) => {
    if (value === undefined) return undefined
    const variance = close.slice(i - ref.period + 1, i + 1).reduce((sum, x) => sum + (x - value) ** 2, 0) / ref.period
    return value + (ref.series === 'bbUpper' ? 1 : -1) * ref.deviation * Math.sqrt(variance)
  })
}
export const referenceKey = (ref: SeriesOperand) => JSON.stringify(ref)
export function strategyReferences(definition: StrategyDefinition): SeriesOperand[] {
  const refs = new Map<string, SeriesOperand>()
  const visit = (node: RuleNode) => { if (node.type === 'group') node.children.forEach(visit); else { refs.set(referenceKey(node.left), node.left); if (node.right.kind === 'series') refs.set(referenceKey(node.right), node.right) } }
  visit(definition.entry); visit(definition.exit)
  return [...refs.values()]
}
export function warmupPeriods(definition: StrategyDefinition): number {
  return Math.max(3, ...strategyReferences(definition).map(ref => ref.series.startsWith('macd') ? ref.slow + ref.signal + 2 : ['close', 'volume'].includes(ref.series) ? 2 : ref.period + 2))
}
export function compileStrategy(candles: Candle[], definition: StrategyDefinition) {
  const refs = strategyReferences(definition)
  const cache = new Map(refs.map(ref => [referenceKey(ref), indicator(candles, ref)]))
  const read = (operand: Operand, i: number): number | undefined => operand.kind === 'constant' ? operand.value : cache.get(referenceKey(operand))?.[i]
  const evaluate = (node: RuleNode, i: number): boolean => {
    if (node.type === 'group') return node.logic === 'AND' ? node.children.every(child => evaluate(child, i)) : node.children.some(child => evaluate(child, i))
    const left = read(node.left, i), right = read(node.right, i)
    if (left === undefined || right === undefined) return false
    if (node.operator === 'gt') return left > right
    if (node.operator === 'lt') return left < right
    if (node.operator === 'gte') return left >= right
    if (node.operator === 'lte') return left <= right
    const previousLeft = read(node.left, i - 1), previousRight = read(node.right, i - 1)
    if (previousLeft === undefined || previousRight === undefined) return false
    return node.operator === 'crossAbove' ? previousLeft <= previousRight && left > right : previousLeft >= previousRight && left < right
  }
  return (index: number, hasPosition: boolean): Evaluation => {
    const values = Object.fromEntries(refs.map(ref => [`${ref.series}(${ref.series.startsWith('macd') ? `${ref.fast},${ref.slow},${ref.signal}` : ref.period})`, cache.get(referenceKey(ref))?.[index] ?? null]))
    if (Object.values(values).some(value => value === null)) return { decision: 'HOLD', reason: 'Aguardando aquecimento dos indicadores.', values }
    if (evaluate(definition.exit, index)) return { decision: hasPosition ? 'SELL' : 'HOLD', reason: hasPosition ? 'Condições de saída atendidas.' : 'Condições de saída ativas; permanece em caixa.', values }
    if (evaluate(definition.entry, index)) return { decision: hasPosition ? 'HOLD' : 'BUY', reason: hasPosition ? 'Posição já aberta neste experimento.' : 'Condições de entrada atendidas.', values }
    return { decision: 'HOLD', reason: 'Nenhuma condição de operação atendida.', values }
  }
}
