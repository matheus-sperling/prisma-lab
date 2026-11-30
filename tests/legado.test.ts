import { describe, expect, it } from 'vitest'
import { converterDefinicaoLegada, converterOpcoesLegadas, converterResultadoLegado, converterValoresSinalLegados, migrarBancoLegado, prepararBancoLegado } from '../server/banco/legado'
import { esquemaEstrategia, modeloPredefinido } from '../shared/utils/estrategia'

// Formato gravado no banco antes de a estrutura passar ao português.
const definicaoAntiga = {
  name: 'Cruzamento MACD', description: 'Compara MACD com a linha de sinal.', interval: '4h',
  entry: { type: 'group', logic: 'AND', children: [
    { type: 'condition', left: { kind: 'series', series: 'macd', period: 14, fast: 12, slow: 26, signal: 9, deviation: 2 }, operator: 'crossAbove', right: { kind: 'series', series: 'macdSignal', period: 14, fast: 12, slow: 26, signal: 9, deviation: 2 } },
    { type: 'group', logic: 'OR', children: [{ type: 'condition', left: { kind: 'series', series: 'close', period: 20, fast: 12, slow: 26, signal: 9, deviation: 2 }, operator: 'lt', right: { kind: 'constant', value: 30 } }] },
  ] },
  exit: { type: 'group', logic: 'AND', children: [{ type: 'condition', left: { kind: 'series', series: 'close', period: 20, fast: 12, slow: 26, signal: 9, deviation: 2 }, operator: 'gte', right: { kind: 'series', series: 'bbMiddle', period: 20, fast: 12, slow: 26, signal: 9, deviation: 2 } }] },
}

describe('Conversão do banco anterior', () => {
  it('traduz a definição de estratégia e mantém as regras válidas', () => {
    const convertida = converterDefinicaoLegada(definicaoAntiga)
    expect(convertida).toMatchObject({ nome: 'Cruzamento MACD', intervalo: '4h', entrada: { tipo: 'grupo', logica: 'E' }, saida: { tipo: 'grupo', logica: 'E' } })
    expect(convertida.entrada.filhos[0]).toEqual({ tipo: 'condicao', esquerda: { tipo: 'serie', indicador: 'macd', periodo: 14, rapido: 12, lento: 26, sinal: 9, desvio: 2 }, operador: 'cruzaAcima', direita: { tipo: 'serie', indicador: 'macdSinal', periodo: 14, rapido: 12, lento: 26, sinal: 9, desvio: 2 } })
    expect(convertida.entrada.filhos[1]).toMatchObject({ tipo: 'grupo', logica: 'OU', filhos: [{ operador: 'menor', direita: { tipo: 'constante', valor: 30 } }] })
    expect(convertida.saida.filhos[0]).toMatchObject({ operador: 'maiorIgual', direita: { indicador: 'bbCentral' } })
    expect(esquemaEstrategia.safeParse(convertida).success).toBe(true)
  })

  it('não altera o que já está no formato novo', () => {
    const atual = modeloPredefinido('bollinger')
    expect(converterDefinicaoLegada(atual)).toBe(atual)
    const opcoes = { inicio: 1, fim: 2, capitalInicial: 3, taxa: 0, slippage: 0 }
    expect(converterOpcoesLegadas(opcoes)).toBe(opcoes)
  })

  it('traduz opções e resultado de backtest', () => {
    expect(converterOpcoesLegadas({ start: 1, end: 2, initialCapital: 1000, feeRate: .001, slippageRate: .0005 })).toEqual({ inicio: 1, fim: 2, capitalInicial: 1000, taxa: .001, slippage: .0005 })
    const resultado = converterResultadoLegado({
      initialCapital: 1000, finalEquity: 1010, netPnl: 10, returnPct: 1, benchmarkReturnPct: 2, maxDrawdownPct: 3, winRate: null, profitFactor: 1.5, closedTrades: 1, totalFees: .2,
      trades: [{ id: 'BTCUSDT-1-SELL', symbol: 'BTCUSDT', side: 'SELL', time: 1, price: 10, quantity: 1, quote: 10, fee: .01, pnl: 1, reason: 'Saída', status: 'FILLED', source: 'BACKTEST' }],
      equity: [{ time: 1, equity: 1000, benchmark: 1000, drawdown: 0 }],
      coverage: [{ symbol: 'BTCUSDT', candles: 2, first: 1, last: 2, warning: null }],
      engineVersion: '1.0.0', dataHash: 'abc', generatedAt: '2026-11-01T00:00:00.000Z',
    })
    expect(resultado).toEqual({
      capitalInicial: 1000, patrimonioFinal: 1010, resultadoLiquido: 10, retornoPct: 1, retornoReferenciaPct: 2, drawdownMaximoPct: 3, taxaAcerto: null, fatorLucro: 1.5, operacoesFechadas: 1, taxasTotais: .2,
      negociacoes: [{ id: 'BTCUSDT-1-SELL', simbolo: 'BTCUSDT', lado: 'SELL', tempo: 1, preco: 10, quantidade: 1, valor: 10, taxa: .01, resultado: 1, motivo: 'Saída', status: 'FILLED', origem: 'BACKTEST' }],
      patrimonio: [{ tempo: 1, patrimonio: 1000, referencia: 1000, drawdown: 0 }],
      cobertura: [{ simbolo: 'BTCUSDT', candles: 2, primeiro: 1, ultimo: 2, aviso: null }],
      versaoMotor: '1.0.0', hashDados: 'abc', geradoEm: '2026-11-01T00:00:00.000Z',
    })
    expect(converterResultadoLegado(null)).toBeNull()
  })

  it('renomeia as séries nas chaves dos valores de sinais', () => {
    expect(converterValoresSinalLegados({ 'rsi(14)': 30, 'macdSignal(12,26,9)': null, 'close(14)': 5 })).toEqual({ 'rsi(14)': 30, 'macdSinal(12,26,9)': null, 'fechamento(14)': 5 })
  })

  it('não mexe em um banco sem as tabelas antigas', async () => {
    const consultas: string[] = []
    const cliente = { query: async (sql: string) => { consultas.push(sql); return { rows: [{ existe: false }] } } }
    await prepararBancoLegado(cliente)
    expect(await migrarBancoLegado(cliente)).toBe(false)
    expect(consultas).toHaveLength(2)
  })
})
