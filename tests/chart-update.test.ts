import { describe, expect, it } from 'vitest'
import { isLastCandleUpdate } from '../app/utils/chart-update'
import type { Candle } from '../shared/types/lab'

const HOUR = 3_600_000
function createCandle(openTime: number, close = 11): Candle {
  return { openTime, closeTime: openTime + HOUR - 1, open: 10, high: 13, low: 8, close, volume: 1, quoteVolume: close }
}

describe('Atualização do gráfico de candles', () => {
  it('reconhece quando só o último candle mudou', () => {
    const previous = [createCandle(0), createCandle(HOUR)]
    expect(isLastCandleUpdate(previous, [createCandle(0), createCandle(HOUR, 12)])).toBe(true)
  })

  it('pede o desenho completo quando entra candle novo ou muda o começo', () => {
    const previous = [createCandle(0), createCandle(HOUR)]
    expect(isLastCandleUpdate(previous, [createCandle(0), createCandle(HOUR), createCandle(2 * HOUR)])).toBe(false)
    expect(isLastCandleUpdate(previous, [createCandle(HOUR), createCandle(2 * HOUR)])).toBe(false)
    expect(isLastCandleUpdate([], [])).toBe(false)
    expect(isLastCandleUpdate(previous, previous)).toBe(false)
  })
})
