import { describe, expect, it } from 'vitest'
import { applyCandleUpdates, composeMarketBatch, addMarketMessage } from '../app/utils/market-batch'
import type { Candle } from '../shared/types/lab'

function createCandle(openTime: number, volume: number, close = 11): Candle {
  return { openTime, closeTime: openTime + 3_599_999, open: 10, high: 13, low: 8, close, volume, quoteVolume: close * volume }
}

const HOUR = 3_600_000

describe('Lote de mensagens do mercado', () => {
  it('guarda só a cotação mais recente de cada moeda', () => {
    const batch = composeMarketBatch()
    addMarketMessage(batch, { e: '24hrMiniTicker', s: 'BTCUSDT', c: '100', o: '80', h: '110', l: '70', v: '5', q: '500' }, { symbol: 'BTCUSDT', interval: '1h', isTracked: () => true }, 1)
    addMarketMessage(batch, { e: '24hrMiniTicker', s: 'BTCUSDT', c: '120', o: '80', h: '125', l: '70', v: '6', q: '700' }, { symbol: 'BTCUSDT', interval: '1h', isTracked: () => true }, 2)
    expect(batch.tickers).toEqual({ BTCUSDT: { symbol: 'BTCUSDT', price: 120, changePercent: 50, high: 125, low: 70, volume: 6, quoteVolume: 700 } })
    expect(batch.lastMessageAt).toBe(2)
  })

  it('ignora cotações de moedas fora da carteira', () => {
    const batch = composeMarketBatch()
    addMarketMessage(batch, { e: '24hrMiniTicker', s: 'PEPEUSDT', c: '1', o: '1', h: '1', l: '1', v: '1', q: '1' }, { symbol: 'BTCUSDT', interval: '1h', isTracked: () => false }, 1)
    expect(batch.tickers).toEqual({})
    expect(batch.lastMessageAt).toBe(1)
  })

  it('guarda o último livro de ofertas e os candles do par em foco, na ordem', () => {
    const batch = composeMarketBatch()
    const context = { symbol: 'BTCUSDT', interval: '1h' as const, isTracked: () => true }
    addMarketMessage(batch, { s: 'BTCUSDT', b: '99', a: '101' }, context, 1)
    addMarketMessage(batch, { s: 'BTCUSDT', b: '98', a: '100' }, context, 2)
    addMarketMessage(batch, { s: 'ETHUSDT', b: '1', a: '2' }, context, 3)
    const kline = (t: number, v: number, interval = '1h') => ({ e: 'kline', s: 'BTCUSDT', k: { t, T: t + HOUR - 1, i: interval, o: '10', h: '13', l: '8', c: '11', v: String(v), q: String(11 * v) } })
    addMarketMessage(batch, kline(0, 5), context, 4)
    addMarketMessage(batch, kline(0, 7), context, 5)
    addMarketMessage(batch, kline(HOUR, 1, '5m'), context, 6)
    expect(batch.book).toEqual({ bid: 98, ask: 100 })
    expect(batch.candles).toEqual([createCandle(0, 5), createCandle(0, 7)])
  })

  it('não guarda candle com número inválido', () => {
    const batch = composeMarketBatch()
    addMarketMessage(batch, { e: 'kline', s: 'BTCUSDT', k: { t: 0, T: HOUR - 1, i: '1h', o: 'x', h: '13', l: '8', c: '11', v: '1', q: '1' } }, { symbol: 'BTCUSDT', interval: '1h', isTracked: () => true }, 1)
    expect(batch.candles).toEqual([])
  })
})

describe('Aplicação dos candles ao vivo', () => {
  it('atualiza o candle aberto e abre o seguinte', () => {
    const rows = [createCandle(0, 50), createCandle(HOUR, 10)]
    const next = applyCandleUpdates(rows, [createCandle(HOUR, 20, 12), createCandle(2 * HOUR, 1)])
    expect(next).toEqual([createCandle(0, 50), createCandle(HOUR, 20, 12), createCandle(2 * HOUR, 1)])
  })

  it('devolve a mesma lista quando nada muda', () => {
    const rows = [createCandle(0, 50)]
    expect(applyCandleUpdates(rows, [createCandle(0, 40)])).toBe(rows)
    expect(applyCandleUpdates([], [createCandle(0, 40)])).toEqual([])
  })

  it('mantém no máximo mil candles', () => {
    const rows = Array.from({ length: 1000 }, (_, index) => createCandle(index * HOUR, 1))
    const next = applyCandleUpdates(rows, [createCandle(1000 * HOUR, 1)])
    expect(next).toHaveLength(1000)
    expect(next[0]!.openTime).toBe(HOUR)
    expect(next.at(-1)!.openTime).toBe(1000 * HOUR)
  })
})
