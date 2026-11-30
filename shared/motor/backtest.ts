import Decimal from 'decimal.js'
import type { OpcoesBacktest, ResultadoBacktest, Candle, PontoPatrimonio, DefinicaoEstrategia, Negociacao } from '../types/lab'
import { compilarEstrategia } from './indicadores'

export const VERSAO_MOTOR = '1.0.0'
export function executarBacktest(definicao: DefinicaoEstrategia, opcoes: OpcoesBacktest, conjuntos: Record<string, Candle[]>): ResultadoBacktest {
  const simbolos = Object.keys(conjuntos).sort()
  if (!simbolos.length) throw new Error('O backtest precisa de pelo menos uma moeda.')
  const alocacao = new Decimal(opcoes.capitalInicial).div(simbolos.length)
  const negociacoes: Negociacao[] = [], curvas = new Map<number, { simbolo: string; patrimonio: number; referencia: number }[]>()
  const cobertura: ResultadoBacktest['cobertura'] = []
  let taxasTotais = new Decimal(0)
  for (const simbolo of simbolos) {
    const candles = conjuntos[simbolo]!.filter(c => c.fechadoEm <= opcoes.fim).sort((a, b) => a.abertoEm - b.abertoEm)
    const noPeriodo = candles.filter(c => c.abertoEm >= opcoes.inicio)
    cobertura.push({ simbolo, candles: noPeriodo.length, primeiro: noPeriodo[0]?.abertoEm ?? null, ultimo: noPeriodo.at(-1)?.fechadoEm ?? null, aviso: noPeriodo.length < 2 ? 'Histórico insuficiente no período.' : noPeriodo[0]!.abertoEm > opcoes.inicio + 86400000 ? 'Listagem ou início de dados posterior ao início do teste.' : null })
    const avaliar = compilarEstrategia(candles, definicao)
    let caixa = alocacao, quantidade = new Decimal(0), custo = new Decimal(0), quantidadeReferencia: Decimal | null = null
    for (let i = 0; i < candles.length; i++) {
      const candle = candles[i]!
      if (candle.abertoEm < opcoes.inicio) continue
      if (quantidadeReferencia === null) quantidadeReferencia = alocacao.div(1 + opcoes.taxa).div(candle.abertura * (1 + opcoes.slippage))
      // A decisão usa só o candle ANTERIOR, já fechado. Uma lacuna nos dados não gera execução retroativa.
      const anterior = candles[i - 1]
      if (anterior && anterior.fechadoEm + 1 === candle.abertoEm) {
        const avaliacao = avaliar(i - 1, quantidade.gt(0))
        if (avaliacao.decisao === 'BUY' && caixa.gt(0)) {
          const preco = candle.abertura * (1 + opcoes.slippage), valor = caixa.div(1 + opcoes.taxa), taxa = valor.mul(opcoes.taxa)
          quantidade = valor.div(preco); custo = valor.plus(taxa); caixa = caixa.minus(custo)
          taxasTotais = taxasTotais.plus(taxa)
          negociacoes.push({ id: `${simbolo}-${candle.abertoEm}-BUY`, simbolo, lado: 'BUY', tempo: candle.abertoEm, preco, quantidade: quantidade.toNumber(), valor: valor.toNumber(), taxa: taxa.toNumber(), resultado: null, motivo: avaliacao.motivo, status: 'FILLED', origem: 'BACKTEST' })
        } else if (avaliacao.decisao === 'SELL' && quantidade.gt(0)) {
          const preco = candle.abertura * (1 - opcoes.slippage), valor = quantidade.mul(preco), taxa = valor.mul(opcoes.taxa), receita = valor.minus(taxa)
          taxasTotais = taxasTotais.plus(taxa)
          negociacoes.push({ id: `${simbolo}-${candle.abertoEm}-SELL`, simbolo, lado: 'SELL', tempo: candle.abertoEm, preco, quantidade: quantidade.toNumber(), valor: valor.toNumber(), taxa: taxa.toNumber(), resultado: receita.minus(custo).toNumber(), motivo: avaliacao.motivo, status: 'FILLED', origem: 'BACKTEST' })
          caixa = caixa.plus(receita); quantidade = new Decimal(0); custo = new Decimal(0)
        }
      }
      const valores = curvas.get(candle.fechadoEm) ?? []
      valores.push({ simbolo, patrimonio: caixa.plus(quantidade.mul(candle.fechamento)).toNumber(), referencia: quantidadeReferencia.mul(candle.fechamento).toNumber() })
      curvas.set(candle.fechadoEm, valores)
    }
  }
  const ultimos = new Map(simbolos.map(simbolo => [simbolo, { patrimonio: alocacao.toNumber(), referencia: alocacao.toNumber() }]))
  const patrimonio: PontoPatrimonio[] = [{ tempo: opcoes.inicio, patrimonio: opcoes.capitalInicial, referencia: opcoes.capitalInicial, drawdown: 0 }]
  let pico = opcoes.capitalInicial, drawdownMaximo = 0
  for (const [tempo, valores] of [...curvas.entries()].sort((a, b) => a[0] - b[0])) {
    valores.forEach(valor => ultimos.set(valor.simbolo, valor))
    const total = [...ultimos.values()].reduce((soma, valor) => soma + valor.patrimonio, 0)
    const referencia = [...ultimos.values()].reduce((soma, valor) => soma + valor.referencia, 0)
    pico = Math.max(pico, total)
    const drawdown = pico > 0 ? (total / pico - 1) * 100 : 0
    drawdownMaximo = Math.min(drawdownMaximo, drawdown)
    patrimonio.push({ tempo, patrimonio: total, referencia, drawdown })
  }
  const vendas = negociacoes.filter(negociacao => negociacao.lado === 'SELL'), ganhos = vendas.filter(negociacao => negociacao.resultado! > 0)
  const lucroBruto = ganhos.reduce((soma, negociacao) => soma + negociacao.resultado!, 0), perdaBruta = vendas.filter(negociacao => negociacao.resultado! < 0).reduce((soma, negociacao) => soma - negociacao.resultado!, 0)
  const ultimo = patrimonio.at(-1)!
  return { capitalInicial: opcoes.capitalInicial, patrimonioFinal: ultimo.patrimonio, resultadoLiquido: ultimo.patrimonio - opcoes.capitalInicial, retornoPct: (ultimo.patrimonio / opcoes.capitalInicial - 1) * 100, retornoReferenciaPct: (ultimo.referencia / opcoes.capitalInicial - 1) * 100, drawdownMaximoPct: Math.abs(drawdownMaximo), taxaAcerto: vendas.length ? ganhos.length / vendas.length * 100 : null, fatorLucro: perdaBruta > 0 ? lucroBruto / perdaBruta : null, operacoesFechadas: vendas.length, taxasTotais: taxasTotais.toNumber(), negociacoes: negociacoes.sort((a, b) => a.tempo - b.tempo || a.simbolo.localeCompare(b.simbolo)), patrimonio, cobertura, versaoMotor: VERSAO_MOTOR, geradoEm: new Date().toISOString() }
}
