import { describe, expect, it } from 'vitest'
import { mergeMarketCandles } from '../app/utils/merge-market-candles'
import type { Candle } from '../shared/types/lab'

function candle(openTime: number, volume: number): Candle {
  return { openTime, closeTime: openTime + 3_599_999, open: 10, high: 13, low: 8, close: 11, volume, quoteVolume: 11 * volume }
}

describe('Histórico e candles ao vivo', () => {
  it('deixa o gráfico vazio enquanto só houver atualizações ao vivo', () => {
    expect(mergeMarketCandles([], [candle(0, 50)])).toEqual([])
  })

  it('usa a atualização mais recente e mantém as viradas de vela durante o carregamento', () => {
    const first = candle(0, 90)
    const current = candle(3_600_000, 75)
    const next = candle(7_200_000, 5)
    const later = candle(10_800_000, 1)
    expect(mergeMarketCandles([first, candle(3_600_000, 10)], [later, current, next])).toEqual([first, current, next, later])
  })

  it('preserva um histórico mais recente que a atualização recebida pelo streaming', () => {
    const recent = candle(3_600_000, 50)
    expect(mergeMarketCandles([recent], [candle(0, 80), candle(3_600_000, 20)])).toEqual([recent])
  })
})
