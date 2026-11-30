import { describe, expect, it } from 'vitest'
import { mesclarCandlesMercado } from '../app/utils/mesclar-candles-mercado'
import type { Candle } from '../shared/types/lab'

function criarCandle(abertura: number, volume: number): Candle {
  return { abertoEm: abertura, fechadoEm: abertura + 3_599_999, abertura: 10, maxima: 13, minima: 8, fechamento: 11, volume, volumeCotacao: 11 * volume }
}

describe('Histórico e candles ao vivo', () => {
  it('deixa o gráfico vazio enquanto só houver atualizações ao vivo', () => {
    expect(mesclarCandlesMercado([], [criarCandle(0, 50)])).toEqual([])
  })

  it('usa a atualização mais recente e mantém as viradas de vela durante o carregamento', () => {
    const primeiro = criarCandle(0, 90)
    const atual = criarCandle(3_600_000, 75)
    const proximo = criarCandle(7_200_000, 5)
    const posterior = criarCandle(10_800_000, 1)
    expect(mesclarCandlesMercado([primeiro, criarCandle(3_600_000, 10)], [posterior, atual, proximo])).toEqual([primeiro, atual, proximo, posterior])
  })

  it('preserva um histórico mais recente que a atualização recebida pelo streaming', () => {
    const recente = criarCandle(3_600_000, 50)
    expect(mesclarCandlesMercado([recente], [criarCandle(0, 80), criarCandle(3_600_000, 20)])).toEqual([recente])
  })
})
