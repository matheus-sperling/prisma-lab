import { z } from 'zod'
import type { RuleNode, RuleGroup, SeriesKind, SeriesOperand, StrategyDefinition } from '../types/lab'

export const SERIES_LABELS: Record<SeriesKind, string> = { close: 'Fechamento', volume: 'Volume', sma: 'Média simples', ema: 'Média exponencial', rsi: 'RSI', macd: 'MACD', macdSignal: 'Sinal MACD', macdHistogram: 'Histograma MACD', bbUpper: 'Bollinger superior', bbMiddle: 'Bollinger central', bbLower: 'Bollinger inferior', atr: 'ATR' }
export const OPERATOR_LABELS = { gt: 'maior que', lt: 'menor que', gte: 'maior ou igual', lte: 'menor ou igual', crossAbove: 'cruza acima', crossBelow: 'cruza abaixo' }
export function series(series: SeriesKind, period = 14): SeriesOperand { return { kind: 'series', series, period, fast: 12, slow: 26, signal: 9, deviation: 2 } }
export function group(logic: 'AND' | 'OR' = 'AND', children: RuleNode[] = []): RuleGroup { return { type: 'group', logic, children } }
export function condition(left: SeriesKind = 'rsi', operator: keyof typeof OPERATOR_LABELS = 'lt', right: number | SeriesKind = 30, period = 14): RuleNode { return { type: 'condition', left: series(left, period), operator, right: typeof right === 'number' ? { kind: 'constant', value: right } : series(right, period) } }
export function preset(kind: 'rsi' | 'ema' | 'macd' | 'bollinger' = 'rsi'): StrategyDefinition {
  if (kind === 'ema') { const entry = condition('ema', 'crossAbove', 'ema', 9); const exit = condition('ema', 'crossBelow', 'ema', 9); if (entry.type === 'condition' && entry.right.kind === 'series') entry.right.period = 21; if (exit.type === 'condition' && exit.right.kind === 'series') exit.right.period = 21; return { name: 'Cruzamento EMA 9 / 21', description: 'Segue mudanças de tendência pelo cruzamento de médias exponenciais.', interval: '1h', entry: group('AND', [entry]), exit: group('AND', [exit]) } }
  if (kind === 'macd') return { name: 'Cruzamento MACD', description: 'Compara MACD (12, 26) com sua linha de sinal de 9 períodos.', interval: '1h', entry: group('AND', [condition('macd', 'crossAbove', 'macdSignal')]), exit: group('AND', [condition('macd', 'crossBelow', 'macdSignal')]) }
  if (kind === 'bollinger') return { name: 'Reversão Bollinger', description: 'Entrada abaixo da banda inferior e saída na banda central (20, 2).', interval: '1h', entry: group('AND', [condition('close', 'lt', 'bbLower', 20)]), exit: group('AND', [condition('close', 'gt', 'bbMiddle', 20)]) }
  return { name: 'RSI · Reversão à média', description: 'Compra com RSI abaixo de 30 e vende acima de 70.', interval: '1h', entry: group('AND', [condition()]), exit: group('AND', [condition('rsi', 'gt', 70)]) }
}

const seriesSchema = z.object({ kind: z.literal('series'), series: z.enum(Object.keys(SERIES_LABELS) as [SeriesKind, ...SeriesKind[]]), period: z.number().int().min(2).max(200), fast: z.number().int().min(2).max(100).default(12), slow: z.number().int().min(3).max(200).default(26), signal: z.number().int().min(2).max(100).default(9), deviation: z.number().min(0.1).max(5).default(2) }).refine(v => v.fast < v.slow, 'O período rápido deve ser menor que o lento.')
const operandSchema = z.union([seriesSchema, z.object({ kind: z.literal('constant'), value: z.number().finite().min(-1e12).max(1e12) })])
const nodeSchema: z.ZodType<RuleNode> = z.lazy(() => z.union([z.object({ type: z.literal('condition'), left: seriesSchema, operator: z.enum(['gt', 'lt', 'gte', 'lte', 'crossAbove', 'crossBelow']), right: operandSchema }), z.object({ type: z.literal('group'), logic: z.enum(['AND', 'OR']), children: z.array(nodeSchema).min(1).max(16) })]))
export const strategySchema = z.object({ name: z.string().trim().min(3).max(90), description: z.string().trim().max(600), interval: z.enum(['1h', '4h', '1d']), entry: nodeSchema, exit: nodeSchema }).superRefine((value, ctx) => {
  let count = 0
  const visit = (node: RuleNode, depth: number) => { count++; if (depth > 4) ctx.addIssue({ code: 'custom', message: 'Use no máximo quatro níveis de regras.' }); if (node.type === 'group') node.children.forEach(n => visit(n, depth + 1)) }
  visit(value.entry, 0); visit(value.exit, 0)
  if (value.entry.type !== 'group' || value.exit.type !== 'group' || count > 64) ctx.addIssue({ code: 'custom', message: 'A estratégia deve ter grupos de entrada e saída e até 64 regras.' })
}).transform(value => value as StrategyDefinition)
export const backtestOptionsSchema = z.object({ start: z.number().int().min(Date.UTC(2026, 9, 3)), end: z.number().int(), initialCapital: z.number().min(50).max(1e8), feeRate: z.number().min(0).max(0.05), slippageRate: z.number().min(0).max(0.05) }).refine(v => v.end > v.start && v.end - v.start <= 180 * 86400000 && v.end <= Date.now(), 'Selecione até 180 dias completos, sem datas futuras.')
