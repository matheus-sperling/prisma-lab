import { describe, expect, it } from 'vitest'
import { convertPortugueseDefinition, convertPortugueseOptions, convertPortugueseResult, convertPortugueseSignalValues, convertPortugueseDatabase, preparePortugueseDatabase } from '../server/database/portuguese-schema'
import { strategySchema, createPresetStrategy } from '../shared/utils/strategy'

// Formato gravado no banco enquanto a estrutura estava em português.
const serie = (indicador: string, periodo: number) => ({ tipo: 'serie', indicador, periodo, rapido: 12, lento: 26, sinal: 9, desvio: 2 })
const portugueseDefinition = {
  nome: 'Cruzamento MACD', descricao: 'Compara MACD com a linha de sinal.', intervalo: '4h',
  entrada: { tipo: 'grupo', logica: 'E', filhos: [
    { tipo: 'condicao', esquerda: serie('macd', 14), operador: 'cruzaAcima', direita: serie('macdSinal', 14) },
    { tipo: 'grupo', logica: 'OU', filhos: [{ tipo: 'condicao', esquerda: serie('fechamento', 20), operador: 'menor', direita: { tipo: 'constante', valor: 30 } }] },
  ] },
  saida: { tipo: 'grupo', logica: 'E', filhos: [{ tipo: 'condicao', esquerda: serie('fechamento', 20), operador: 'maiorIgual', direita: serie('bbCentral', 20) }] },
}
const series = (name: string, period: number) => ({ type: 'series', series: name, period, fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, deviation: 2 })

describe('Conversão do banco em português', () => {
  it('traduz a definição de estratégia e mantém as regras válidas', () => {
    const converted = convertPortugueseDefinition(portugueseDefinition)
    expect(converted).toMatchObject({ name: 'Cruzamento MACD', interval: '4h', entry: { type: 'group', logic: 'AND' }, exit: { type: 'group', logic: 'AND' } })
    expect(converted.entry.children[0]).toEqual({ type: 'condition', left: series('macd', 14), operator: 'crossesAbove', right: series('macdSignal', 14) })
    expect(converted.entry.children[1]).toMatchObject({ type: 'group', logic: 'OR', children: [{ operator: 'lessThan', right: { type: 'constant', value: 30 } }] })
    expect(converted.exit.children[0]).toMatchObject({ operator: 'greaterOrEqual', right: { series: 'bollingerMiddle' } })
    expect(strategySchema.safeParse(converted).success).toBe(true)
  })

  it('não altera o que já está em inglês', () => {
    const current = createPresetStrategy('bollinger')
    expect(convertPortugueseDefinition(current)).toBe(current)
    const options = { startTime: 1, endTime: 2, initialCapital: 3, feeRate: 0, slippageRate: 0 }
    expect(convertPortugueseOptions(options)).toBe(options)
  })

  it('para com erro diante de um valor sem tradução', () => {
    expect(() => convertPortugueseDefinition({ ...portugueseDefinition, saida: { tipo: 'grupo', logica: 'XOU', filhos: [] } })).toThrow(/sem tradução/)
    expect(() => convertPortugueseSignalValues({ 'desconhecido(3)': 1 })).toThrow(/sem tradução/)
  })

  it('traduz opções e resultado de backtest', () => {
    expect(convertPortugueseOptions({ inicio: 1, fim: 2, capitalInicial: 1000, taxa: .001, slippage: .0005 })).toEqual({ startTime: 1, endTime: 2, initialCapital: 1000, feeRate: .001, slippageRate: .0005 })
    const result = convertPortugueseResult({
      capitalInicial: 1000, patrimonioFinal: 1010, resultadoLiquido: 10, retornoPct: 1, retornoReferenciaPct: 2, drawdownMaximoPct: 3, taxaAcerto: null, fatorLucro: 1.5, operacoesFechadas: 1, taxasTotais: .2,
      negociacoes: [{ id: 'BTCUSDT-1-SELL', simbolo: 'BTCUSDT', lado: 'SELL', tempo: 1, preco: 10, quantidade: 1, valor: 10, taxa: .01, resultado: 1, motivo: 'Saída', status: 'FILLED', origem: 'BACKTEST' }],
      patrimonio: [{ tempo: 1, patrimonio: 1000, referencia: 1000, drawdown: 0 }],
      cobertura: [{ simbolo: 'BTCUSDT', candles: 2, primeiro: 1, ultimo: 2, aviso: null }],
      versaoMotor: '1.0.0', hashDados: 'abc', geradoEm: '2026-11-01T00:00:00.000Z',
    })
    expect(result).toEqual({
      initialCapital: 1000, finalEquity: 1010, netPnl: 10, returnPercent: 1, benchmarkReturnPercent: 2, maxDrawdownPercent: 3, winRate: null, profitFactor: 1.5, closedTradeCount: 1, totalFees: .2,
      trades: [{ id: 'BTCUSDT-1-SELL', symbol: 'BTCUSDT', side: 'SELL', time: 1, price: 10, quantity: 1, quoteAmount: 10, fee: .01, pnl: 1, reason: 'Saída', status: 'FILLED', source: 'BACKTEST' }],
      equityCurve: [{ time: 1, equity: 1000, benchmark: 1000, drawdown: 0 }],
      coverage: [{ symbol: 'BTCUSDT', candleCount: 2, firstTime: 1, lastTime: 2, warning: null }],
      engineVersion: '1.0.0', dataHash: 'abc', generatedAt: '2026-11-01T00:00:00.000Z',
    })
    expect(convertPortugueseResult(null)).toBeNull()
  })

  it('renomeia as séries nas chaves dos valores de sinais', () => {
    expect(convertPortugueseSignalValues({ 'rsi(14)': 30, 'macdSinal(12,26,9)': null, 'fechamento(14)': 5, 'bbInferior(20,2)': 1 })).toEqual({ 'rsi(14)': 30, 'macdSignal(12,26,9)': null, 'close(14)': 5, 'bollingerLower(20,2)': 1 })
  })

  it('não mexe em um banco sem as tabelas em português', async () => {
    const queries: string[] = []
    const client = { query: async (sql: string) => { queries.push(sql); return { rows: [{ has_tables: false }] } } }
    await preparePortugueseDatabase(client)
    expect(await convertPortugueseDatabase(client)).toBe(false)
    expect(queries).toHaveLength(2)
  })
})
