import { describe, expect, it } from 'vitest'
import {
  TEST_HISTORY_BARS,
  TEST_TICK_SAMPLES,
  type TestCandle,
} from '../app/utils/prism-scene/stage-ascii'
import {
  applyLiveKlineUpdate,
  applyLiveTradeUpdate,
  composeInitialTicksFromCandle,
  composeSeededTestMarket,
  markTestMarketDisconnected,
  parseBinanceAggTrade,
  parseBinanceKlineRow,
  parseBinanceStreamKline,
} from '../app/utils/live-test-market'

function createRawKlines(count: number, baseTime = 1_700_000_000_000): unknown[] {
  return Array.from({ length: count }, (_, index) => {
    const open = 96000 + index * 10
    const close = open + (index % 2 === 0 ? 15 : -8)
    const high = Math.max(open, close) + 12
    const low = Math.min(open, close) - 9
    const openTime = baseTime + index * 60_000
    const closeTime = openTime + 59_999
    return [openTime, String(open), String(high), String(low), String(close), '12.5', closeTime]
  })
}

function createRawAggTrades(count: number, basePrice = 96200): unknown[] {
  return Array.from({ length: count }, (_, index) => ({
    a: 1000 + index,
    p: String(basePrice + Math.sin(index * 0.4) * 14),
    q: '0.05',
    T: 1_700_001_080_000 + index * 1000,
  }))
}

describe('protocolo e estado do mercado ao vivo da Binance (#teste)', () => {
  it('interpreta klines REST, klines de stream e negócios aggTrade rejeitando entradas malformadas', () => {
    const row = createRawKlines(1)[0]
    expect(parseBinanceKlineRow(row)).toEqual({
      open: 96000,
      high: 96027,
      low: 95991,
      close: 96015,
      openTime: 1_700_000_000_000,
      closeTime: 1_700_000_059_999,
    })
    expect(parseBinanceKlineRow([0, '0', '1', '1', '1', '0', 1])).toBeNull()
    expect(parseBinanceKlineRow(null)).toBeNull()

    const streamKline = parseBinanceStreamKline({
      e: 'kline',
      k: { t: 1_700_001_080_000, T: 1_700_001_139_999, o: '96200', h: '96240', l: '96180', c: '96230', x: true },
    })
    expect(streamKline).toEqual({
      candle: {
        open: 96200,
        high: 96240,
        low: 96180,
        close: 96230,
        openTime: 1_700_001_080_000,
        closeTime: 1_700_001_139_999,
      },
      isClosed: true,
    })
    expect(parseBinanceStreamKline({ e: 'kline', k: { o: 'NaN' } })).toBeNull()

    expect(parseBinanceAggTrade({ e: 'aggTrade', p: '96250.50', T: 1_700_001_090_000 })).toEqual({
      price: 96250.5,
      tradeTime: 1_700_001_090_000,
    })
    expect(parseBinanceAggTrade({ e: 'aggTrade', p: '-10', T: 100 })).toBeNull()
  })

  it('semeia 18 candles fechados, 1 candle atual e 36 ticks reais da Binance; cai para OHLC real se aggTrades falhar', () => {
    const rawKlines = createRawKlines(TEST_HISTORY_BARS + 1)
    const rawTrades = createRawAggTrades(TEST_TICK_SAMPLES)
    const seeded = composeSeededTestMarket(rawKlines, rawTrades, 1_700_001_100_000)

    expect(seeded).not.toBeNull()
    expect(seeded!.isLiveConnected).toBe(true)
    expect(seeded!.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(seeded!.ticks).toHaveLength(TEST_TICK_SAMPLES)
    expect(seeded!.liveCandle.openTime).toBe(1_700_000_000_000 + TEST_HISTORY_BARS * 60_000)
    expect(seeded!.liveCandle.close).toBeCloseTo(Number((rawTrades[TEST_TICK_SAMPLES - 1] as { p: string }).p), 6)

    // Falha parcial: aggTrades vazio/nulo, mas klines válidos ainda conectam ao vivo usando OHLC real.
    const partial = composeSeededTestMarket(rawKlines, null, 1_700_001_100_000)
    expect(partial).not.toBeNull()
    expect(partial!.isLiveConnected).toBe(true)
    expect(partial!.ticks).toHaveLength(TEST_TICK_SAMPLES)
    expect(partial!.ticks[0]).toBeCloseTo(partial!.liveCandle.open, 6)
    expect(partial!.ticks[TEST_TICK_SAMPLES - 1]).toBeCloseTo(partial!.liveCandle.close, 6)

    // Menos de 19 klines ou resposta inválida nunca conecta nem inventa dados.
    expect(composeSeededTestMarket(createRawKlines(TEST_HISTORY_BARS), rawTrades)).toBeNull()
    expect(composeSeededTestMarket(null, rawTrades)).toBeNull()

    const ohlcCandle: TestCandle = { open: 100, high: 110, low: 95, close: 105, openTime: 0, closeTime: 59_999 }
    const syntheticFromOhlc = composeInitialTicksFromCandle(ohlcCandle, TEST_TICK_SAMPLES)
    expect(syntheticFromOhlc).toHaveLength(TEST_TICK_SAMPLES)
    expect(Math.max(...syntheticFromOhlc)).toBeLessThanOrEqual(110)
    expect(Math.min(...syntheticFromOhlc)).toBeGreaterThanOrEqual(95)
  })

  it('atualiza o minuto atual e promove o candle fechado para o histórico na virada real de minuto sem duplicar', () => {
    const seeded = composeSeededTestMarket(createRawKlines(TEST_HISTORY_BARS + 1), createRawAggTrades(TEST_TICK_SAMPLES))!
    const secondHistoryTime = seeded.historyCandles[1]!.openTime
    const firstLiveOpenTime = seeded.liveCandle.openTime

    // Atualização dentro do mesmo minuto mantém as 18 barras intactas.
    const sameMinute = applyLiveKlineUpdate(seeded, {
      candle: { ...seeded.liveCandle, high: seeded.liveCandle.high + 25, close: seeded.liveCandle.close + 12 },
      isClosed: false,
    }, 1_700_001_110_000)
    expect(sameMinute.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(sameMinute.historyCandles[0]!.openTime).toBe(seeded.historyCandles[0]!.openTime)
    expect(sameMinute.liveCandle.close).toBe(seeded.liveCandle.close + 12)

    // Virada de minuto via isClosed: true promove o candle fechado para o fim do histórico.
    const closedCandle: TestCandle = { ...sameMinute.liveCandle, close: sameMinute.liveCandle.close + 5 }
    const rolledByClose = applyLiveKlineUpdate(sameMinute, { candle: closedCandle, isClosed: true }, 1_700_001_140_000)
    expect(rolledByClose.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(rolledByClose.historyCandles[0]!.openTime).toBe(secondHistoryTime)
    expect(rolledByClose.historyCandles[TEST_HISTORY_BARS - 1]).toEqual(closedCandle)
    expect(rolledByClose.liveCandle.openTime).toBe(closedCandle.closeTime + 1)
    expect(rolledByClose.liveCandle.open).toBe(closedCandle.close)

    // Próximo kline do novo minuto (mesmo openTime do novo candle) não promove duas vezes.
    const nextMinuteTick = applyLiveKlineUpdate(rolledByClose, {
      candle: {
        open: closedCandle.close,
        high: closedCandle.close + 10,
        low: closedCandle.close - 4,
        close: closedCandle.close + 6,
        openTime: rolledByClose.liveCandle.openTime,
        closeTime: rolledByClose.liveCandle.openTime + 59_999,
      },
      isClosed: false,
    }, 1_700_001_145_000)
    expect(nextMinuteTick.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(nextMinuteTick.historyCandles[TEST_HISTORY_BARS - 1]!.openTime).toBe(firstLiveOpenTime)

    // Virada de minuto direta (sem receber o evento x=true intermediário) também promove com segurança.
    const skippedClose = applyLiveKlineUpdate(sameMinute, {
      candle: {
        open: 96300,
        high: 96320,
        low: 96290,
        close: 96315,
        openTime: firstLiveOpenTime + 60_000,
        closeTime: firstLiveOpenTime + 119_999,
      },
      isClosed: false,
    }, 1_700_001_142_000)
    expect(skippedClose.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(skippedClose.historyCandles[TEST_HISTORY_BARS - 1]!.openTime).toBe(firstLiveOpenTime)
    expect(skippedClose.liveCandle.openTime).toBe(firstLiveOpenTime + 60_000)
  })

  it('empilha cada negócio aggTrade nos 36 ticks, atualiza máxima/mínima/fechamento e registra a direção', () => {
    const seeded = composeSeededTestMarket(createRawKlines(TEST_HISTORY_BARS + 1), createRawAggTrades(TEST_TICK_SAMPLES))!
    const previousClose = seeded.liveCandle.close

    const up = applyLiveTradeUpdate(seeded, { price: previousClose + 45, tradeTime: 1_700_001_120_000 }, 1_700_001_120_100)
    expect(up.ticks).toHaveLength(TEST_TICK_SAMPLES)
    expect(up.ticks[0]).toBe(seeded.ticks[1])
    expect(up.ticks[TEST_TICK_SAMPLES - 1]).toBe(previousClose + 45)
    expect(up.liveCandle.close).toBe(previousClose + 45)
    expect(up.liveCandle.high).toBeGreaterThanOrEqual(previousClose + 45)
    expect(up.lastTickDirection).toBe(1)
    expect(up.lastTickTime).toBe(1_700_001_120_100)

    const down = applyLiveTradeUpdate(up, { price: previousClose - 60, tradeTime: 1_700_001_121_000 }, 1_700_001_121_100)
    expect(down.liveCandle.low).toBeLessThanOrEqual(previousClose - 60)
    expect(down.lastTickDirection).toBe(-1)

    const flat = applyLiveTradeUpdate(down, { price: previousClose - 60, tradeTime: 1_700_001_122_000 }, 1_700_001_122_100)
    expect(flat.lastTickDirection).toBe(0)
  })

  it('preserva máxima/mínima e fechamento de aggTrade mais recente quando um kline atrasado do mesmo minuto chega depois', () => {
    const seeded = composeSeededTestMarket(createRawKlines(TEST_HISTORY_BARS + 1), createRawAggTrades(TEST_TICK_SAMPLES))!
    const tradePrice = seeded.liveCandle.high + 80
    const afterTrade = applyLiveTradeUpdate(seeded, { price: tradePrice, tradeTime: 1_700_001_130_000 }, 1_700_001_130_050)

    const laggingKline = parseBinanceStreamKline({
      e: 'kline',
      E: 1_700_001_129_500,
      k: {
        t: afterTrade.liveCandle.openTime,
        T: afterTrade.liveCandle.closeTime,
        o: String(afterTrade.liveCandle.open),
        h: String(seeded.liveCandle.high),
        l: String(seeded.liveCandle.low),
        c: String(seeded.liveCandle.close),
        x: false,
      },
    })!
    const merged = applyLiveKlineUpdate(afterTrade, laggingKline, 1_700_001_130_100)
    expect(merged.liveCandle.close).toBe(tradePrice)
    expect(merged.liveCandle.high).toBe(tradePrice)
    expect(merged.liveCandle.low).toBeLessThanOrEqual(seeded.liveCandle.low)
  })

  it('marca o snapshot como desconectado ao pausar o feed para nunca exibir cotação congelada como ao vivo', () => {
    const seeded = composeSeededTestMarket(createRawKlines(TEST_HISTORY_BARS + 1), createRawAggTrades(TEST_TICK_SAMPLES))!
    expect(seeded.isLiveConnected).toBe(true)
    const disconnected = markTestMarketDisconnected(seeded)
    expect(disconnected.isLiveConnected).toBe(false)
    expect(disconnected.lastTickDirection).toBe(0)
    expect(markTestMarketDisconnected(disconnected)).toBe(disconnected)
  })
})
