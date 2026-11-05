import { describe, expect, it } from 'vitest'
import { atr, compileStrategy, ema, indicator, rsi, sma } from '../shared/engine/indicators'
import { runBacktest } from '../shared/engine/backtest'
import { accountFill, clientOrderId, floorStep } from '../shared/engine/execution'
import { backtestOptionsSchema, condition, group, preset, series, strategySchema } from '../shared/utils/strategy'
import { PORTFOLIO, PORTFOLIO_SYMBOLS } from '../shared/data/portfolio'
import { canonicalDataset } from '../shared/engine/data-hash'
import type { Candle, StrategyDefinition } from '../shared/types/lab'

const start = Date.UTC(2026, 9, 3)
function candle(index: number, close: number, open = close): Candle { return { openTime: start + index * 3600000, closeTime: start + (index + 1) * 3600000 - 1, open, close, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, volume: 100, quoteVolume: close * 100 } }
function basic(entry = condition('close', 'gt', 10), exit = condition('close', 'gt', 100)): StrategyDefinition { return { name: 'Estratégia de teste', description: '', interval: '1h', entry: group('AND', [entry]), exit: group('AND', [exit]) } }
const options = { start, end: start + 5 * 3600000 - 1, initialCapital: 100, feeRate: 0, slippageRate: 0 }

describe('Indicadores com aquecimento explícito', () => {
  it('calcula SMA sem preencher dados ausentes', () => { expect(sma([1, 2, 3, 4, 5], 3).slice(0, 2)).toEqual([undefined, undefined]); expect(sma([1, 2, 3, 4, 5], 3).slice(2)).toEqual([2, 3, 4]) })
  it('semeia EMA com média simples', () => { expect(ema([1, 2, 3, 4, 5], 3).slice(2)).toEqual([2, 3, 4]) })
  it('trata RSI de alta, queda e preço constante', () => { expect(rsi(Array.from({ length: 20 }, (_, i) => i + 1), 14)[14]).toBe(100); expect(rsi(Array.from({ length: 20 }, (_, i) => 20 - i), 14)[14]).toBe(0); expect(rsi(Array(20).fill(10), 14)[14]).toBe(50) })
  it('usa desvio populacional nas bandas', () => { const candles = [1, 2, 3].map((v, i) => candle(i, v)); const upper = indicator(candles, { ...series('bbUpper', 3), deviation: 2 }); expect(upper[2]).toBeCloseTo(2 + 2 * Math.sqrt(2 / 3), 12) })
  it('a linha de sinal MACD só existe após seu próprio aquecimento', () => { const candles = Array.from({ length: 50 }, (_, i) => candle(i, 10)); const output = indicator(candles, series('macdSignal')); expect(output[32]).toBeUndefined(); expect(output[33]).toBe(0) })
  it('considera o fechamento anterior no true range do ATR', () => { const candles = [candle(0, 10), candle(1, 20)]; expect(atr(candles, 2)[1]).toBeCloseTo(6.5) })
})
describe('Avaliação das regras', () => {
  it('cruzamento ocorre somente na transição', () => { const rows = [9, 11, 12].map((value, i) => candle(i, value)); const evaluate = compileStrategy(rows, basic(condition('close', 'crossAbove', 10))); expect(evaluate(1, false).decision).toBe('BUY'); expect(evaluate(2, false).decision).toBe('HOLD') })
  it('saída prevalece quando entrada e saída estão ativas', () => { const evaluate = compileStrategy([candle(0, 150)], basic()); expect(evaluate(0, true).decision).toBe('SELL'); expect(evaluate(0, false).decision).toBe('HOLD') })
  it('grupos E/OU mantêm sua lógica', () => { const definition = basic(); definition.entry = group('OR', [condition('close', 'lt', 0), group('AND', [condition('close', 'gt', 10), condition('volume', 'gt', 50)])]); expect(compileStrategy([candle(0, 20)], definition)(0, false).decision).toBe('BUY') })
  it('não opera antes do aquecimento', () => { expect(compileStrategy([candle(0, 10)], preset())(0, false).decision).toBe('HOLD') })
})
describe('Backtest causal e custos', () => {
  it('executa na abertura seguinte e nunca no fechamento que gerou o sinal', () => { const data = [candle(0, 12, 11), candle(1, 22, 20), candle(2, 31, 30)]; const result = runBacktest(basic(), options, { BTCUSDT: data }); expect(result.trades).toHaveLength(1); expect(result.trades[0]?.time).toBe(data[1]!.openTime); expect(result.trades[0]?.price).toBe(20); expect(result.finalEquity).toBeCloseTo(155) })
  it('mudar uma vela futura não altera operações passadas', () => { const data = [candle(0, 12), candle(1, 20), candle(2, 30), candle(3, 40)]; const before = runBacktest(basic(), options, { BTCUSDT: data }); const after = runBacktest(basic(), options, { BTCUSDT: [...data.slice(0, 3), candle(3, 9000)] }); expect(before.trades.filter(t => t.time < data[3]!.openTime)).toEqual(after.trades.filter(t => t.time < data[3]!.openTime)) })
  it('não abre posição retroativa através de uma lacuna', () => { const result = runBacktest(basic(), options, { BTCUSDT: [candle(0, 12), candle(2, 20)] }); expect(result.trades).toHaveLength(0) })
  it('taxas e slippage reduzem o patrimônio sem ultrapassar o caixa', () => { const result = runBacktest(basic(condition('close', 'gt', 0)), { ...options, feeRate: .01, slippageRate: .01 }, { BTCUSDT: [candle(0, 100), candle(1, 100)] }); expect(result.trades[0]?.price).toBe(101); expect(result.totalFees).toBeCloseTo(100 / 1.01 * .01); expect(result.finalEquity).toBeCloseTo(100 / 1.01 / 1.01); expect(result.finalEquity).toBeGreaterThan(0) })
  it('mantém em caixa a parcela de moedas sem histórico', () => { const result = runBacktest(basic(), options, { BTCUSDT: [], ETHUSDT: [] }); expect(result.finalEquity).toBe(100); expect(result.coverage.every(row => row.warning)).toBe(true); expect(result.winRate).toBeNull(); expect(result.profitFactor).toBeNull() })
  it('o drawdown acompanha as perdas de patrimônio', () => { const result = runBacktest(basic(), options, { BTCUSDT: [candle(0, 12), candle(1, 20), candle(2, 10)] }); expect(result.maxDrawdownPct).toBeCloseTo(50) })
})
describe('Livro de execução e isolamento', () => {
  it('atribui compra e venda parcial apenas ao caixa recebido', () => { const original = { cash: '200', quantity: '0', costBasis: '0', realizedPnl: '0' }; const second = structuredClone(original); const bought = accountFill(original, { side: 'BUY', price: '100', quantity: '1', commission: '.1', commissionAsset: 'USDT', baseAsset: 'BTC' }); const sold = accountFill(bought, { side: 'SELL', price: '120', quantity: '.5', commission: '.06', commissionAsset: 'USDT', baseAsset: 'BTC' }); expect(Number(sold.cash)).toBeCloseTo(159.84); expect(Number(sold.quantity)).toBe(.5); expect(Number(sold.costBasis)).toBeCloseTo(50.05); expect(Number(sold.realizedPnl)).toBeCloseTo(9.89); expect(original).toEqual(second) })
  it('desconta comissão na moeda comprada da quantidade recebida', () => { const bought = accountFill({ cash: '100', quantity: '0', costBasis: '0', realizedPnl: '0' }, { side: 'BUY', price: '100', quantity: '1', commission: '.001', commissionAsset: 'BTC', baseAsset: 'BTC' }); expect(Number(bought.quantity)).toBe(.999); expect(Number(bought.cash)).toBe(0) })
  it('recusa vender a posição de outro experimento', () => { expect(() => accountFill({ cash: '0', quantity: '.1', costBasis: '10', realizedPnl: '0' }, { side: 'SELL', price: '100', quantity: '1', commission: '0', commissionAsset: 'USDT', baseAsset: 'BTC' })).toThrow('excede a posição') })
  it('recusa exceder o caixa reservado', () => { expect(() => accountFill({ cash: '5', quantity: '0', costBasis: '0', realizedPnl: '0' }, { side: 'BUY', price: '100', quantity: '1', commission: '0', commissionAsset: 'USDT', baseAsset: 'BTC' })).toThrow('excede o caixa') })
  it('arredonda lotes para baixo com precisão decimal', () => { expect(floorStep('0.123456789', '0.00001')).toBe('0.12345'); expect(floorStep('123.4', '1')).toBe('123'); expect(floorStep('0.00000019', '0.00000001')).toBe('0.00000019') })
  it('gera identificadores estáveis dentro do limite da Binance', () => { const id = clientOrderId('b095ccf0-92e1-4a6c-96b9-15ff28407190', 'd266a674-4a30-4f11-921b-b1b3e70178e5'); expect(id.length).toBeLessThanOrEqual(36); expect(id).toMatch(/^tcc_[a-z0-9_]+$/) })
})
describe('Validação e carteira de origem', () => {
  it('normaliza a ordem de chaves alterada pelo JSONB antes de calcular hashes', () => { const original = { BTCUSDT: [candle(0, 100)] }; const reordered = { BTCUSDT: original.BTCUSDT.map(c => Object.fromEntries(Object.entries(c).reverse()) as unknown as Candle) }; expect(canonicalDataset(original)).toBe(canonicalDataset(reordered)) })
  it('preserva exatamente 40 pares únicos, incluindo stablecoins', () => { expect(PORTFOLIO).toHaveLength(40); expect(new Set(PORTFOLIO_SYMBOLS).size).toBe(40); expect(PORTFOLIO_SYMBOLS).toContain('USDCUSDT'); expect(PORTFOLIO_SYMBOLS).toContain('FDUSDUSDT'); expect(PORTFOLIO.at(-1)?.asset).toBe('DASH') })
  it('aceita os quatro modelos e rejeita períodos inválidos', () => { for (const key of ['rsi', 'ema', 'macd', 'bollinger'] as const) expect(strategySchema.safeParse(preset(key)).success).toBe(true); const invalid = preset(); if (invalid.entry.children[0]?.type === 'condition') invalid.entry.children[0].left.period = 0; expect(strategySchema.safeParse(invalid).success).toBe(false) })
  it('recusa grupos vazios e combinações excessivamente profundas', () => { const empty = preset(); empty.entry.children = []; expect(strategySchema.safeParse(empty).success).toBe(false); const deep = preset(); deep.entry = group('AND', [group('AND', [group('AND', [group('AND', [group('AND', [condition()])])])])]); expect(strategySchema.safeParse(deep).success).toBe(false) })
  it('recusa backtest anterior à seleção ou no futuro', () => { expect(backtestOptionsSchema.safeParse({ ...options, start: Date.UTC(2026, 8, 1) }).success).toBe(false); expect(backtestOptionsSchema.safeParse({ ...options, end: Date.now() + 86400000 }).success).toBe(false) })
})
