import { describe, expect, it } from 'vitest'
import { mergeMarketCandles } from '../app/utils/merge-market-candles'
import type { Candle } from '../shared/types/lab'

function createCandle(open: number, volume: number): Candle {
  return { openTime: open, closeTime: open + 3_599_999, open: 10, high: 13, low: 8, close: 11, volume, quoteVolume: 11 * volume }
}

describe('Histórico e candles ao vivo', () => {
  it('deixa o gráfico vazio enquanto só houver atualizações ao vivo', () => {
    expect(mergeMarketCandles([], [createCandle(0, 50)])).toEqual([])
  })

  it('usa a atualização mais recente e mantém as viradas de vela durante o carregamento', () => {
    const first = createCandle(0, 90)
    const current = createCandle(3_600_000, 75)
    const next = createCandle(7_200_000, 5)
    const later = createCandle(10_800_000, 1)
    expect(mergeMarketCandles([first, createCandle(3_600_000, 10)], [later, current, next])).toEqual([first, current, next, later])
  })

  it('preserva um histórico mais recente que a atualização recebida pelo streaming', () => {
    const recent = createCandle(3_600_000, 50)
    expect(mergeMarketCandles([recent], [createCandle(0, 80), createCandle(3_600_000, 20)])).toEqual([recent])
  })
})
