import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ema, rsi } from '../shared/engine/indicators'
import {
  POINTER_TILT,
  PRISM_DEPTH,
  PRISM_FACE_CORNERS,
  STOP_COUNT,
  getCameraPose,
  getFittedFov,
  type CameraPose,
  type Vector3,
} from '../app/utils/prism-scene/model'
import {
  COMPLETE_STAGE_REVEAL,
  DEFAULT_STAGE_REVEAL,
  HIDDEN_RULE_REVEAL,
  HIDDEN_TEST_REVEAL,
  IDLE_TEST_PLAYBACK,
  CHART_CELL_PX,
  RULE_BARS,
  RULE_PLOT_MAX_U,
  RULE_PLOT_MIN_U,
  RULE_BURST_DURATION_SECONDS,
  RULE_BURST_SPEED_PX,
  RULE_DATA_SAMPLES,
  RULE_PLAYBACK_CYCLE_SECONDS,
  RULE_PLAYBACK_FADE_SECONDS,
  RULE_PLAYBACK_HOLD_SECONDS,
  RULE_PLAYBACK_SWEEP_SECONDS,
  RULE_RSI_OVERBOUGHT,
  RULE_RSI_THRESHOLD,
  STILL_TEST_PLAYBACK,
  TEST_HISTORY_BARS,
  TEST_HISTORY_ROWS,
  TEST_LENS_OPEN_SECONDS,
  TEST_LENS_RESWEEP_START_SECONDS,
  TEST_LENS_SCAN_SECONDS,
  TEST_SPLIT_U,
  TEST_TICK_SAMPLES,
  composeBeamAsciiRect,
  composeExampleCloses,
  composeFallbackTestMarket,
  composeInitialStageReveal,
  composePrismAsciiRect,
  composeRuleAsciiData,
  composeTestLensAsciiData,
  composeTestLensLabels,
  formatTestLivePriceLabel,
  getChartCell,
  getRulePlotU,
  pickHistoryTrades,
  getRuleBurst,
  getRulePlaybackFrame,
  getTestLensPlaybackFrame,
  getTestLiveColorTarget,
  getTestPointerMood,
  resolveTestTickWaveDirection,
  shouldStartTestTickWave,
  TEST_TICK_WAVE_SECONDS,
  stepTestLiveBias,
  type ScreenPoint,
  type TestCandle,
  type TestLiveMarketSnapshot,
} from '../app/utils/prism-scene/stage-ascii'
import {
  STAGE_LABEL_FONT_SIZE_PX,
  STAGE_LABEL_SECONDARY_FONT_SIZE_PX,
  composeStageLabelGlyphs,
} from '../app/utils/prism-scene/ray-label-atlas'

function projectPoint(point: Vector3, pose: CameraPose, width: number, height: number): ScreenPoint {
  const aspect = width / height
  const subtract = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const normalize = (a: Vector3): Vector3 => {
    const length = Math.hypot(...a) || 1
    return [a[0] / length, a[1] / length, a[2] / length]
  }
  const cross = (a: Vector3, b: Vector3): Vector3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const forward = normalize(subtract(pose.target, pose.position))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const offset = subtract(point, pose.position)
  const depth = dot(offset, forward)
  const halfHeight = Math.tan(getFittedFov(pose.fov, aspect) * Math.PI / 360)
  const ndcX = dot(offset, right) / depth / (halfHeight * aspect)
  const ndcY = dot(offset, up) / depth / halfHeight
  return { x: (ndcX * 0.5 + 0.5) * width, y: (0.5 - ndcY * 0.5) * height }
}

function rotateEulerXYZ([x, y, z]: Vector3, rotationX: number, rotationY: number): Vector3 {
  // Mesma ordem intrínseca 'XYZ' do Three.js (M = Rx * Ry): aplica Ry primeiro, depois Rx.
  const cosineY = Math.cos(rotationY), sineY = Math.sin(rotationY)
  const rotatedX = x * cosineY + z * sineY
  const rotatedZ = -x * sineY + z * cosineY
  const cosineX = Math.cos(rotationX), sineX = Math.sin(rotationX)
  return [rotatedX, y * cosineX - rotatedZ * sineX, y * sineX + rotatedZ * cosineX]
}

/** Distância assinada (positiva para dentro) de um ponto até as três arestas do triângulo projetado. */
function getTriangleClearance(point: ScreenPoint, apex: ScreenPoint, bottomLeft: ScreenPoint, bottomRight: ScreenPoint): number {
  const edgeClearance = (a: ScreenPoint, b: ScreenPoint, interior: ScreenPoint) => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const length = Math.hypot(dx, dy) || 1
    const crossPoint = (point.x - a.x) * dy - (point.y - a.y) * dx
    const crossInterior = (interior.x - a.x) * dy - (interior.y - a.y) * dx
    const sign = crossInterior >= 0 ? 1 : -1
    return (crossPoint * sign) / length
  }
  return Math.min(
    edgeClearance(apex, bottomLeft, bottomRight),
    edgeClearance(bottomLeft, bottomRight, apex),
    edgeClearance(bottomRight, apex, bottomLeft),
  )
}

describe('dados ASCII da regra (#prisma)', () => {
  it('é determinística e dispara RSI(14) < 30 com preço acima da EMA(50) no motor real', () => {
    const closes = composeExampleCloses()
    expect(closes).toEqual(composeExampleCloses())

    const emaValues = ema(closes, 50)
    const rsiValues = rsi(closes, 14)
    const rule = composeRuleAsciiData()
    const absoluteIndex = closes.length - 30 + rule.signalIndex

    expect(rule.signalIndex).toBeGreaterThan(10)
    expect(rsiValues[absoluteIndex]!).toBeLessThan(RULE_RSI_THRESHOLD)
    expect(closes[absoluteIndex]!).toBeGreaterThan(emaValues[absoluteIndex]!)
    expect(rule.signalPriceNorm).toBeGreaterThan(rule.signalEmaNorm)
    expect(rule.signalRsiNorm).toBeLessThan(rule.rsiThresholdNorm)
    expect(rule.bandWidthRatio).toBeLessThan(2.6)
    expect(rule.bandWidthRatio).toBeGreaterThan(1)
  })

  it('mostra uma venda (RSI cruzando abaixo de 70) antes da compra, as duas confirmadas no motor real', () => {
    const closes = composeExampleCloses()
    const emaValues = ema(closes, 50)
    const rsiValues = rsi(closes, 14)
    const rule = composeRuleAsciiData()
    const start = closes.length - 30

    expect(rule.signals.map(signal => signal.side)).toEqual(['sell', 'buy'])
    const [sell, buy] = rule.signals
    expect(sell!.index).toBe(10)
    expect(buy!.index).toBe(20)
    expect(rsiValues[start + sell!.index - 1]!).toBeGreaterThanOrEqual(RULE_RSI_OVERBOUGHT)
    expect(rsiValues[start + sell!.index]!).toBeLessThan(RULE_RSI_OVERBOUGHT)
    expect(rsiValues[start + buy!.index]!).toBeLessThan(RULE_RSI_THRESHOLD)
    expect(closes[start + buy!.index]!).toBeGreaterThan(emaValues[start + buy!.index]!)
    expect(buy!.u).toBe(rule.signalU)
    expect(sell!.u).toBeCloseTo(10 / 29)
    expect(rule.overboughtNorm).toBe(0.7)
  })

  it('guarda RSI, EMA e bandas em ponto flutuante, com sobrecompra no início e sobrevenda na compra', () => {
    const rule = composeRuleAsciiData()
    expect(rule.texels).toBeInstanceOf(Float32Array)
    expect(rule.width).toBe(RULE_DATA_SAMPLES)
    expect(rule.texels).toHaveLength(RULE_DATA_SAMPLES * 4)
    for (let column = 0; column < RULE_DATA_SAMPLES; column++) {
      const [rsiNorm, emaNorm, upper, lower] = rule.texels.subarray(column * 4, column * 4 + 4)
      expect(upper!).toBeGreaterThan(lower!)
      // A EMA pode vir de baixo da escala, mas nunca passa por cima dela.
      expect(emaNorm!).toBeLessThan(1)
      for (const value of [rsiNorm!, upper!, lower!]) {
        expect(value).toBeGreaterThan(0)
        expect(value).toBeLessThan(1)
      }
    }
    // Ela já está à vista bem antes da venda e da compra.
    expect(rule.texels[Math.round(0.3 * (RULE_DATA_SAMPLES - 1)) * 4 + 1]!).toBeGreaterThan(0)
    const getRsi = (u: number) => rule.texels[Math.round(u * (RULE_DATA_SAMPLES - 1)) * 4]!
    expect(getRsi(0)).toBeGreaterThan(rule.overboughtNorm)
    expect(getRsi(rule.signalU)).toBeLessThan(rule.rsiThresholdNorm)
  })

  it('monta 30 velas coerentes: a abertura é o fechamento anterior e o pavio envolve o corpo', () => {
    const { candleTexels } = composeRuleAsciiData()
    expect(candleTexels).toHaveLength(RULE_BARS * 4)
    expect(candleTexels).toEqual(composeRuleAsciiData().candleTexels)
    for (let bar = 0; bar < RULE_BARS; bar++) {
      const [low, open, close, high] = candleTexels.subarray(bar * 4, bar * 4 + 4)
      expect(low!).toBeLessThan(Math.min(open!, close!))
      expect(high!).toBeGreaterThan(Math.max(open!, close!))
      expect(low!).toBeGreaterThan(0)
      expect(high!).toBeLessThan(1)
      if (bar > 0) expect(open!).toBe(candleTexels[(bar - 1) * 4 + 2])
    }
  })

  it('põe as curvas na área delas, com EMA(50), 70 e 30 na margem direita sem cobrir a última vela', () => {
    const rule = composeRuleAsciiData()
    expect(getRulePlotU(0)).toBe(RULE_PLOT_MIN_U)
    expect(getRulePlotU(1)).toBe(RULE_PLOT_MAX_U)
    const halfPitch = (RULE_PLOT_MAX_U - RULE_PLOT_MIN_U) / (RULE_BARS - 1) / 2
    expect(RULE_PLOT_MIN_U - halfPitch).toBeGreaterThanOrEqual(0)
    expect(rule.labels.map(item => item.text)).toEqual(['EMA(50)', 'RSI(14)', '30', '70', 'VENDA', 'COMPRA'])
    expect(rule.labels.find(item => item.text === 'VENDA')).toMatchObject({ tone: 'red', revealKey: 'sell' })
    expect(rule.labels.find(item => item.text === 'COMPRA')).toMatchObject({ revealKey: 'buy' })
    for (const label of rule.labels) {
      expect(label.u).toBeGreaterThanOrEqual(0)
      expect(label.u).toBeLessThanOrEqual(1)
      expect(label.v).toBeGreaterThanOrEqual(0)
      expect(label.v).toBeLessThanOrEqual(1)
    }
    // No palco mais estreito medido (~330 px CSS), 70 e 30 começam depois da última vela.
    const width = 330
    const thresholdBox = composeStageLabelGlyphs('70', STAGE_LABEL_FONT_SIZE_PX * 0.62, 'right')
    expect(0.99 * width - thresholdBox.capsuleWidthPx).toBeGreaterThan((RULE_PLOT_MAX_U + halfPitch) * width)
  })
})

describe('grade fina dos gráficos', () => {
  it('divide cada vela num número inteiro de colunas, perto do tamanho pedido', () => {
    expect(getChartCell(140, 10, 4.5)).toBeCloseTo(14 / 3)
    for (const width of [180, 260, 420, 640]) {
      const cell = getChartCell(width, 18, CHART_CELL_PX.high)
      const columns = width / 18 / cell
      expect(columns).toBeCloseTo(Math.round(columns))
      expect(columns).toBeGreaterThanOrEqual(2)
    }
  })

  it('não devolve célula nula nem infinita com medidas inválidas', () => {
    for (const cell of [getChartCell(0, 18, 4.5), getChartCell(Number.NaN, 18, 4.5), getChartCell(200, 0, 4.5)]) expect(cell).toBe(4.5)
  })
})

describe('compras e vendas do backtest', () => {
  const composeCandles = (closes: number[]): TestCandle[] => closes.map((close, index) => {
    const open = closes[index - 1] ?? close
    return { open, close, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, openTime: index, closeTime: index }
  })

  it('compra e vende só onde o fechamento cruza a EMA(5), mesmo que a venda saia no prejuízo', () => {
    const closes = [100, 100, 100, 100, 100, 99, 98, 103, 104, 97, 96, 95, 101, 106, 110, 104, 100, 98]
    const trades = pickHistoryTrades(composeCandles(closes))
    const average = ema(closes, 5)
    expect(trades.length).toBeGreaterThan(0)
    expect(trades.length).toBeLessThanOrEqual(2)
    for (const { buyIndex, sellIndex } of trades) {
      expect(buyIndex).toBeLessThan(sellIndex)
      expect(closes[buyIndex]!).toBeGreaterThan(average[buyIndex]!)
      expect(closes[buyIndex - 1]!).toBeLessThanOrEqual(average[buyIndex - 1]!)
      expect(closes[sellIndex]!).toBeLessThan(average[sellIndex]!)
      expect(closes[sellIndex - 1]!).toBeGreaterThanOrEqual(average[sellIndex - 1]!)
    }
    expect(trades.some(({ buyIndex, sellIndex }) => closes[sellIndex]! < closes[buyIndex]!)).toBe(true)
  })

  it('não inventa operação sem cruzamento nem com o mercado parado', () => {
    expect(pickHistoryTrades(composeCandles(Array.from({ length: 18 }, (_, index) => 100 + index)))).toEqual([])
    expect(pickHistoryTrades(composeCandles(Array.from({ length: 18 }, () => 100)))).toEqual([])
  })

  it('fica com os dois pares mais recentes', () => {
    const closes = Array.from({ length: 18 }, (_, index) => 100 + (index % 4 < 2 ? 5 : -5))
    const trades = pickHistoryTrades(composeCandles(closes))
    expect(trades).toHaveLength(2)
    expect(trades[1]!.sellIndex).toBeGreaterThanOrEqual(14)
  })
})

describe('replay de compra e venda (#prisma)', () => {
  const { signals } = composeRuleAsciiData()
  const [sell, buy] = signals

  it('varre o gráfico, acende cada sinal ao ser cruzado e não acende antes', () => {
    const start = getRulePlaybackFrame(0, signals)
    expect(start).toMatchObject({ headU: 0, fade: 1, sellAge: -1, buyAge: -1, cycleIndex: 0 })

    const beforeSell = getRulePlaybackFrame(sell!.u * RULE_PLAYBACK_SWEEP_SECONDS - 0.01, signals)
    expect(beforeSell.sellAge).toBe(-1)

    const afterSell = getRulePlaybackFrame(sell!.u * RULE_PLAYBACK_SWEEP_SECONDS + 0.5, signals)
    expect(afterSell.sellAge).toBeCloseTo(0.5)
    expect(afterSell.buyAge).toBe(-1)

    const afterBuy = getRulePlaybackFrame(buy!.u * RULE_PLAYBACK_SWEEP_SECONDS + 0.2, signals)
    expect(afterBuy.buyAge).toBeCloseTo(0.2)
    expect(afterBuy.sellAge).toBeGreaterThan(afterBuy.buyAge)
    expect(afterBuy.headU).toBeCloseTo(buy!.u + 0.2 / RULE_PLAYBACK_SWEEP_SECONDS)
  })

  it('segura tudo aceso na pausa, apaga no fim e recomeça o ciclo', () => {
    const hold = getRulePlaybackFrame(RULE_PLAYBACK_SWEEP_SECONDS + RULE_PLAYBACK_HOLD_SECONDS * 0.5, signals)
    expect(hold.headU).toBe(1)
    expect(hold.fade).toBe(1)

    const fading = getRulePlaybackFrame(RULE_PLAYBACK_SWEEP_SECONDS + RULE_PLAYBACK_HOLD_SECONDS + RULE_PLAYBACK_FADE_SECONDS * 0.5, signals)
    expect(fading.fade).toBeCloseTo(0.5)

    const next = getRulePlaybackFrame(RULE_PLAYBACK_CYCLE_SECONDS + 0.1, signals)
    expect(next.cycleIndex).toBe(1)
    expect(next.fade).toBe(1)
    expect(next.sellAge).toBe(-1)
    expect(next.headU).toBeCloseTo(0.1 / RULE_PLAYBACK_SWEEP_SECONDS)

    expect(getRulePlaybackFrame(Number.NaN, signals).headU).toBe(0)
    expect(getRulePlaybackFrame(-3, signals).cycleIndex).toBe(0)
  })
})

describe('explosão de grãos a cada sinal (#prisma)', () => {
  it('não empurra antes do sinal, com idade inválida nem depois do fim', () => {
    expect(getRuleBurst(-0.1, 1).strength).toBe(0)
    expect(getRuleBurst(Number.NaN, 1).strength).toBe(0)
    expect(getRuleBurst(RULE_BURST_DURATION_SECONDS + 0.01, 1).strength).toBe(0)
  })

  it('abre a frente da onda na velocidade certa e enfraquece com o tempo', () => {
    expect(getRuleBurst(0.5, 1).radius).toBeCloseTo(RULE_BURST_SPEED_PX * 0.5)
    expect(getRuleBurst(0.5, 2).radius).toBeCloseTo(RULE_BURST_SPEED_PX)
    expect(getRuleBurst(0.5, 2).strength).toBeCloseTo(getRuleBurst(0.5, 1).strength * 2)
    expect(getRuleBurst(0, 1).strength).toBeGreaterThan(getRuleBurst(0.4, 1).strength)
    expect(getRuleBurst(0.4, 1).strength).toBeGreaterThan(0)
  })
})

describe('dados ASCII da Lente do Presente (#teste)', () => {
  it('gera fallback determinístico com 18 candles históricos, 36 ticks e sem preço inventado', () => {
    const fallback = composeFallbackTestMarket()
    expect(fallback.isLiveConnected).toBe(false)
    expect(fallback.historyCandles).toHaveLength(TEST_HISTORY_BARS)
    expect(fallback.ticks).toHaveLength(TEST_TICK_SAMPLES)
    expect(fallback).toEqual(composeFallbackTestMarket())

    const lens = composeTestLensAsciiData()
    expect(lens.historyWidth).toBe(TEST_HISTORY_BARS)
    expect(lens.historyHeight).toBe(TEST_HISTORY_ROWS)
    expect(lens.historyTexels.length).toBe(TEST_HISTORY_BARS * TEST_HISTORY_ROWS * 4)
    expect(lens.tickWidth).toBe(TEST_TICK_SAMPLES)
    expect(lens.tickTexels.length).toBe(TEST_TICK_SAMPLES)
    expect(lens.splitU).toBeCloseTo(TEST_SPLIT_U, 6)
    expect(lens.isLiveConnected).toBe(false)
    expect(lens.livePrice).toBeNull()
    expect(lens.lastHistoryCloseV).toBeGreaterThanOrEqual(0.14)
    expect(lens.lastHistoryCloseV).toBeLessThanOrEqual(0.86)

    let markCount = 0
    for (let slot = 0; slot < TEST_HISTORY_BARS; slot++) {
      const row0 = slot * 4
      const row1 = (TEST_HISTORY_BARS + slot) * 4
      const bodyBottom = lens.historyTexels[row0]! 
      const bodyTop = lens.historyTexels[row0 + 1]!
      const wickBottom = lens.historyTexels[row0 + 2]!
      const wickTop = lens.historyTexels[row0 + 3]!
      expect(lens.historyTexels[row1]).toBe(1)
      expect(wickBottom).toBeGreaterThanOrEqual(0.10)
      expect(wickTop).toBeLessThanOrEqual(0.90)
      expect(bodyBottom).toBeGreaterThanOrEqual(wickBottom - 0.01)
      expect(bodyTop).toBeLessThanOrEqual(wickTop + 0.01)
      expect(bodyTop).toBeGreaterThan(bodyBottom)
      const markCode = lens.historyTexels[row1 + 3]!
      expect([0, 0.5, 1]).toContain(markCode)
      if (markCode > 0) markCount++
    }
    expect(markCount).toBe(lens.trades.length * 2)
    expect(lens.trades.length).toBeGreaterThan(0)

    for (let tick = 0; tick < TEST_TICK_SAMPLES; tick++) {
      const tickNorm = lens.tickTexels[tick]!
      expect(tickNorm).toBeGreaterThanOrEqual(0.139)
      expect(tickNorm).toBeLessThanOrEqual(0.861)
    }
  })

  it('mantém micro-escala estável e centrada quando todos os 36 ticks e o candle atual estão parados no mesmo preço', () => {
    const fallback = composeFallbackTestMarket()
    const flatPrice = 96000
    const flatSnapshot: TestLiveMarketSnapshot = {
      isLiveConnected: true,
      historyCandles: fallback.historyCandles,
      liveCandle: {
        open: flatPrice,
        high: flatPrice,
        low: flatPrice,
        close: flatPrice,
        openTime: 1_700_000_000_000,
        closeTime: 1_700_000_059_999,
      },
      ticks: Array.from({ length: TEST_TICK_SAMPLES }, () => flatPrice),
      lastTickDirection: 0,
      lastTickTime: 1_700_000_010_000,
    }
    const lens = composeTestLensAsciiData(flatSnapshot)
    expect(lens.isLiveConnected).toBe(true)
    expect(lens.livePrice).toBe(flatPrice)
    expect(Number.isFinite(lens.liveCandleNorm.closeV)).toBe(true)
    expect(lens.liveCandleNorm.closeV).toBeCloseTo(0.5, 1)
    expect(lens.liveCandleNorm.highV).toBeGreaterThan(lens.liveCandleNorm.lowV)
    for (let tick = 0; tick < TEST_TICK_SAMPLES; tick++) {
      const tickNorm = lens.tickTexels[tick]!
      expect(tickNorm).toBeCloseTo(0.5, 1)
    }
  })

  it('desacelera o scanner até AGORA, abre a lente sem apagar a direita no re-sweep e não inventa ordens', () => {
    expect(IDLE_TEST_PLAYBACK).toMatchObject({ scanU: 0, isScanning: false, openEase: 0 })
    expect(STILL_TEST_PLAYBACK.openEase).toBe(1)
    expect(STILL_TEST_PLAYBACK.isScanning).toBe(false)

    const start = getTestLensPlaybackFrame(0)
    expect(start).toMatchObject({ scanU: 0, isScanning: true, isFirstScan: true, openEase: 0, chromaticFront: 0 })

    const halfScan = getTestLensPlaybackFrame(TEST_LENS_SCAN_SECONDS * 0.5)
    expect(halfScan.isScanning).toBe(true)
    expect(halfScan.isFirstScan).toBe(true)
    // easeOutCubic(0.5) = 0.875: avança rápido no início e freia perto de AGORA.
    expect(halfScan.scanU).toBeCloseTo(0.875, 4)
    expect(halfScan.openEase).toBe(0)

    const midOpen = getTestLensPlaybackFrame(TEST_LENS_SCAN_SECONDS + TEST_LENS_OPEN_SECONDS * 0.5)
    expect(midOpen.isScanning).toBe(false)
    expect(midOpen.openEase).toBeGreaterThan(0.9)
    expect(midOpen.chromaticFront).toBeGreaterThan(1.0)

    const duringResweep = getTestLensPlaybackFrame(TEST_LENS_RESWEEP_START_SECONDS + 0.5)
    expect(duringResweep.isScanning).toBe(true)
    expect(duringResweep.isFirstScan).toBe(false)
    expect(duringResweep.openEase).toBe(1)

    // Nenhum quadro da coreografia carrega ordem de compra ou venda: não há regra real por trás delas.
    expect(Object.keys(getTestLensPlaybackFrame(20))).not.toContain('orderAge')

    expect(getTestLensPlaybackFrame(Number.NaN).scanU).toBe(0)
    expect(getTestLensPlaybackFrame(-4).openEase).toBe(0)
  })

  it('formata o preço ao vivo, omite CONECTANDO em movimento reduzido e cabe sem colisão em 1024×768', () => {
    const closeTime = 1_700_000_042_000
    const nowTime = 1_700_000_000_000
    expect(formatTestLivePriceLabel(96418.2, closeTime, nowTime, false)).toBe('BTC 96.418,20 · 00:42')
    expect(formatTestLivePriceLabel(96418.2, closeTime, nowTime, true)).toBe('BTC 96.418,20')
    expect(formatTestLivePriceLabel(96418.2, nowTime - 5000, nowTime, false)).toBe('BTC 96.418,20 · 00:00')
    expect(formatTestLivePriceLabel(96418.2, nowTime + 95_000, nowTime, false)).toBe('BTC 96.418,20 · 00:59')

    const reducedLabels = composeTestLensLabels({
      isLiveConnected: false,
      isReduced: true,
      isCompact: false,
      livePrice: null,
      liveCloseTime: closeTime,
      nowMs: nowTime,
      tickFlashSigned: 0,
      openEase: 1,
    })
    expect(reducedLabels.map(item => item.text)).toEqual(['BACKTEST', 'AGORA', 'DEMO'])

    const offlineLabels = composeTestLensLabels({
      isLiveConnected: false,
      isReduced: false,
      isCompact: false,
      livePrice: null,
      liveCloseTime: closeTime,
      nowMs: nowTime,
      tickFlashSigned: 0,
      openEase: 1,
    })
    expect(offlineLabels.some(item => item.text === 'CONECTANDO BINANCE')).toBe(true)
    expect(offlineLabels.every(item => !/\d/.test(item.text))).toBe(true)

    const liveLabels = composeTestLensLabels({
      isLiveConnected: true,
      isReduced: false,
      isCompact: false,
      livePrice: 96418.2,
      liveCloseTime: closeTime,
      nowMs: nowTime,
      tickFlashSigned: 0.8,
      openEase: 1,
    })
    expect(liveLabels.map(item => item.text)).toEqual([
      'BACKTEST',
      'AGORA',
      '• DEMO · AO VIVO',
      'BTC 96.418,20 · 00:42',
    ])
    const priceSpec = liveLabels.find(item => item.text.startsWith('BTC'))!
    expect(priceSpec.size).toBe('secondary')
    expect(priceSpec.tone).toBe('green')
    expect(liveLabels.some(item => /COMPRA|VENDA/.test(item.text))).toBe(false)

    // Orçamento horizontal em 1024×768 (palco ~460,8 px): BTC ... nunca encosta em AGORA.
    const stageWidthPx = 460.8
    const advanceRatio = 0.62
    const agoraBox = composeStageLabelGlyphs('AGORA', STAGE_LABEL_FONT_SIZE_PX * advanceRatio, 'center')
    const priceBox = composeStageLabelGlyphs(priceSpec.text, STAGE_LABEL_SECONDARY_FONT_SIZE_PX * advanceRatio, 'right')
    const agoraRightPx = TEST_SPLIT_U * stageWidthPx + agoraBox.capsuleWidthPx * 0.5
    const priceLeftPx = priceSpec.u * stageWidthPx - priceBox.capsuleWidthPx
    expect(priceLeftPx - agoraRightPx).toBeGreaterThan(30)

    // Modo compacto (768 px, palco ~345,6 px): rótulo desconectado encurta para CONECTANDO e mantém folga contra AGORA.
    const compactOfflineLabels = composeTestLensLabels({
      isLiveConnected: false,
      isReduced: false,
      isCompact: true,
      livePrice: null,
      liveCloseTime: closeTime,
      nowMs: nowTime,
      tickFlashSigned: 0,
      openEase: 1,
    })
    const compactOffline = compactOfflineLabels.find(item => item.v === 0.02 && item.align === 'right')!
    expect(compactOffline.text).toBe('CONECTANDO')
    const compactWidthPx = 345.6
    const compactBox = composeStageLabelGlyphs(compactOffline.text, STAGE_LABEL_SECONDARY_FONT_SIZE_PX * advanceRatio, 'right')
    const compactAgoraRightPx = TEST_SPLIT_U * compactWidthPx + agoraBox.capsuleWidthPx * 0.5
    const compactLeftPx = compactOffline.u * compactWidthPx - compactBox.capsuleWidthPx
    expect(compactLeftPx - compactAgoraRightPx).toBeGreaterThan(35)
  })

  it('calcula polaridade cromática contínua, preserva a direção da onda de tick e tinge rótulos conforme alta ou queda', () => {
    const bullishCandle = { openV: 0.42, closeV: 0.60, lowV: 0.38, highV: 0.64, isUp: true }
    const bearishCandle = { openV: 0.60, closeV: 0.42, lowV: 0.38, highV: 0.64, isUp: false }

    // Polaridade alvo combina direção do candle vivo com o impulso do último negócio, sempre em [-1..1].
    expect(getTestLiveColorTarget(bullishCandle, 0)).toBeGreaterThan(0.5)
    expect(getTestLiveColorTarget(bearishCandle, 0)).toBeLessThan(-0.5)
    expect(getTestLiveColorTarget(bullishCandle, 1)).toBeLessThanOrEqual(1)
    expect(getTestLiveColorTarget(bearishCandle, -1)).toBeGreaterThanOrEqual(-1)
    // Impulso forte contrário puxa a polaridade na direção do negócio sem estourar limites.
    expect(getTestLiveColorTarget(bullishCandle, -1)).toBeLessThan(getTestLiveColorTarget(bullishCandle, 0))
    // Candle plano ou com valores não finitos nunca produz NaN.
    const flatCandle = { openV: 0.5, closeV: 0.5, lowV: 0.45, highV: 0.55, isUp: true }
    expect(getTestLiveColorTarget(flatCandle, 0)).toBeCloseTo(0.55, 5)
    expect(Number.isFinite(getTestLiveColorTarget({ ...flatCandle, openV: Number.NaN }, 0))).toBe(true)

    // Suavização temporal converge sem saltos bruscos, aceita taxa customizada e ignora delta inválido.
    const stepped = stepTestLiveBias(1, -1, 0.16)
    expect(stepped).toBeLessThan(1)
    expect(stepped).toBeGreaterThan(-1)
    const fasterStepped = stepTestLiveBias(1, -1, 0.16, 12)
    expect(fasterStepped).toBeLessThan(stepped)
    expect(stepTestLiveBias(0.5, -1, 0)).toBe(0.5)
    expect(stepTestLiveBias(0.5, -1, -0.2)).toBe(0.5)
    expect(stepTestLiveBias(0.5, -1, Number.POSITIVE_INFINITY)).toBe(0.5)
    expect(stepTestLiveBias(0.5, -1, Number.NaN)).toBe(0.5)

    // Direção da onda de tick nunca vira verde por acidente em queda ou tick neutro.
    expect(resolveTestTickWaveDirection(-1, true)).toBe(-1)
    expect(resolveTestTickWaveDirection(1, false)).toBe(1)
    expect(resolveTestTickWaveDirection(0, false)).toBe(-1)
    expect(resolveTestTickWaveDirection(0, true)).toBe(1)

    // Uma onda de tick por vez: a próxima só nasce depois que a atual se apagou.
    expect(shouldStartTestTickWave(-10, 3)).toBe(true)
    expect(shouldStartTestTickWave(3, 3.3)).toBe(false)
    expect(shouldStartTestTickWave(3, 3 + TEST_TICK_WAVE_SECONDS)).toBe(true)
    expect(shouldStartTestTickWave(3, 3 + TEST_TICK_WAVE_SECONDS + 1)).toBe(true)

    // Direção do cursor em px CSS (y para baixo): subir → verde (+1), descer → vermelho (-1), parado → fallback.
    expect(getTestPointerMood(0, -400, -1)).toBeGreaterThan(0.7)
    expect(getTestPointerMood(0, 400, 1)).toBeLessThan(-0.7)
    expect(getTestPointerMood(0, 0, -0.6)).toBeCloseTo(-0.6, 5)
    expect(getTestPointerMood(Number.NaN, Number.NaN, 0.4)).toBeCloseTo(0.4, 5)

    // Rótulos de #teste reagem à polaridade viva (vermelho em candle de queda, verde em alta) 
    const bearishLabels = composeTestLensLabels({
      isLiveConnected: true,
      isReduced: false,
      isCompact: false,
      livePrice: 96120.5,
      liveCloseTime: 1_700_000_042_000,
      nowMs: 1_700_000_000_000,
      tickFlashSigned: 0,
      openEase: 1,
      isLiveUp: false,
    })
    expect(bearishLabels.find(item => item.text.includes('DEMO'))?.tone).toBe('red')
    expect(bearishLabels.find(item => item.text.startsWith('BTC'))?.tone).toBe('red')
    expect(bearishLabels.find(item => item.text === 'AGORA')?.tone).toBe('red')
  })
})

describe('retângulos estáveis no buffer WebGL', () => {
  it('inscreve o gráfico de #prisma estritamente dentro do triângulo projetado com borda metálica em 1440×900, 1280×720 e 1024×768', () => {
    const viewports: readonly [number, number, number][] = [
      [1440, 900, 1],
      [1440, 900, 2],
      [1280, 720, 1],
      [1024, 768, 1],
    ]
    for (const [width, height, pixelRatio] of viewports) {
      const pose = getCameraPose(2 / (STOP_COUNT - 1), width / height)
      const [apex, bottomLeft, bottomRight] = PRISM_FACE_CORNERS.map(
        ([x, y]) => projectPoint([x, y, PRISM_DEPTH / 2], pose, width, height),
      ) as [ScreenPoint, ScreenPoint, ScreenPoint]

      const rect = composePrismAsciiRect(apex, bottomLeft, bottomRight, height, pixelRatio)
      expect(rect.width, `${width}×${height}`).toBeGreaterThan(160 * pixelRatio)
      expect(rect.height, `${width}×${height}`).toBeGreaterThan(120 * pixelRatio)

      // Converte os 4 cantos do buffer (y para cima) de volta para CSS (y para baixo) e verifica folga real.
      const leftCss = rect.minX / pixelRatio
      const rightCss = (rect.minX + rect.width) / pixelRatio
      const bottomCss = height - rect.minY / pixelRatio
      const topCss = height - (rect.minY + rect.height) / pixelRatio
      const corners: ScreenPoint[] = [
        { x: leftCss, y: topCss },
        { x: rightCss, y: topCss },
        { x: leftCss, y: bottomCss },
        { x: rightCss, y: bottomCss },
      ]
      for (const corner of corners) {
        expect(getTriangleClearance(corner, apex, bottomLeft, bottomRight), `${width}×${height}`).toBeGreaterThanOrEqual(12)
      }
    }

    // Projeção degenerada ou NaN devolve retângulo vazio seguro sem NaN.
    const invalid = composePrismAsciiRect({ x: Number.NaN, y: 0 }, { x: 0, y: 100 }, { x: 100, y: 100 }, 900, 1)
    expect(invalid).toEqual({ minX: 0, minY: 0, width: 0, height: 0 })
  })

  it('mantém o gráfico inscrito na face frontal girada do prisma em todos os extremos de POINTER_TILT e sem travar o movimento', () => {
    const engineSource = readFileSync(resolve(import.meta.dirname, '../app/utils/prism-scene/engine.ts'), 'utf8')
    expect(engineSource).not.toContain('tiltScale')
    expect(engineSource).not.toContain('swayScale')
    expect(engineSource).toContain('applyMatrix4(this.prism.matrixWorld)')

    const maxRotationX = POINTER_TILT.x + 0.03
    const maxRotationY = POINTER_TILT.y + 0.06
    const tilts: readonly [number, number][] = [
      [0, 0],
      [-maxRotationX, -maxRotationY],
      [-maxRotationX, maxRotationY],
      [maxRotationX, -maxRotationY],
      [maxRotationX, maxRotationY],
    ]
    const viewports: readonly [number, number][] = [[1440, 900], [1280, 720], [1024, 768]]
    for (const [width, height] of viewports) {
      const pose = getCameraPose(2 / (STOP_COUNT - 1), width / height)
      for (const [rotationX, rotationY] of tilts) {
        const [apex, bottomLeft, bottomRight] = PRISM_FACE_CORNERS.map(
          ([x, y]) => projectPoint(rotateEulerXYZ([x, y, PRISM_DEPTH / 2], rotationX, rotationY), pose, width, height),
        ) as [ScreenPoint, ScreenPoint, ScreenPoint]
        const rect = composePrismAsciiRect(apex, bottomLeft, bottomRight, height, 1)
        expect(rect.width, `${width}×${height} tilt(${rotationX},${rotationY})`).toBeGreaterThan(105)
        expect(rect.height, `${width}×${height} tilt(${rotationX},${rotationY})`).toBeGreaterThan(105)

        const corners: ScreenPoint[] = [
          { x: rect.minX, y: height - (rect.minY + rect.height) },
          { x: rect.minX + rect.width, y: height - (rect.minY + rect.height) },
          { x: rect.minX, y: height - rect.minY },
          { x: rect.minX + rect.width, y: height - rect.minY },
        ]
        for (const corner of corners) {
          expect(getTriangleClearance(corner, apex, bottomLeft, bottomRight), `${width}×${height} tilt(${rotationX},${rotationY})`).toBeGreaterThanOrEqual(12)
        }
      }
    }
  })

  it('posiciona a faixa de #teste reta no buffer, longe do texto, topbar e trilho direito sem NaN', () => {
    const wide = composeBeamAsciiRect({ x: 1080, y: 450 }, 1440, 900, 2)
    expect(wide.minX / 2).toBeGreaterThanOrEqual(Math.round(1440 * 0.45))
    expect((wide.minX + wide.width) / 2).toBeLessThanOrEqual(1440 - 68)
    expect(900 - (wide.minY + wide.height) / 2).toBeGreaterThanOrEqual(76)
    expect(wide.minY / 2).toBeGreaterThanOrEqual(28)

    const clampedLeft = composeBeamAsciiRect({ x: 120, y: -200 }, 1440, 900, 1)
    expect(clampedLeft.minX).toBeGreaterThanOrEqual(Math.round(1440 * 0.45))
    expect(900 - (clampedLeft.minY + clampedLeft.height)).toBe(76)

    const medium = composeBeamAsciiRect({ x: 760, y: 384 }, 1024, 768, 1)
    expect(medium.minX).toBeGreaterThanOrEqual(Math.round(1024 * 0.45))
    expect(medium.minX + medium.width).toBeLessThanOrEqual(1024 - 68)
    expect(768 - (medium.minY + medium.height)).toBeGreaterThanOrEqual(76)
    expect(medium.minY).toBeGreaterThanOrEqual(28)

    const narrow = composeBeamAsciiRect({ x: 600, y: 340 }, 768, 640, 1)
    expect(narrow.minX).toBeGreaterThanOrEqual(24)
    expect(narrow.minX + narrow.width).toBeLessThanOrEqual(768 - 68)

    const fallback = composeBeamAsciiRect({ x: Number.NaN, y: Number.POSITIVE_INFINITY }, 1440, 900, 1)
    expect(Number.isFinite(fallback.minX)).toBe(true)
    expect(Number.isFinite(fallback.minY)).toBe(true)
    expect(fallback.width).toBeGreaterThan(0)
    expect(fallback.height).toBeGreaterThan(0)
  })

  it('evita flash inicial antes da entrada da parada com movimento e completa tudo em movimento reduzido ou parada já ultrapassada', () => {
    expect(DEFAULT_STAGE_REVEAL.ruleChart).toBe(1)
    expect(DEFAULT_STAGE_REVEAL.testPlayback).toBe(1)
    expect(COMPLETE_STAGE_REVEAL.rulePlayback).toBe(1)
    expect(COMPLETE_STAGE_REVEAL.testPlayback).toBe(1)

    expect(HIDDEN_RULE_REVEAL).toEqual({ ruleChart: 0, ruleRsi: 0, ruleEma: 0, ruleSignal: 0, rulePlayback: 0 })
    expect(HIDDEN_TEST_REVEAL).toEqual({ testHistory: 0, testNow: 0, testDemo: 0, testPlayback: 0 })

    const freshMotion = composeInitialStageReveal({ isReduced: false, isRulePassed: false, isTestPassed: false })
    expect(freshMotion).toEqual({ ...HIDDEN_RULE_REVEAL, ...HIDDEN_TEST_REVEAL })

    const passedRuleOnly = composeInitialStageReveal({ isReduced: false, isRulePassed: true, isTestPassed: false })
    expect(passedRuleOnly.ruleChart).toBe(1)
    expect(passedRuleOnly.ruleSignal).toBe(1)
    expect(passedRuleOnly.rulePlayback).toBe(1)
    expect(passedRuleOnly.testHistory).toBe(0)
    expect(passedRuleOnly.testDemo).toBe(0)
    expect(passedRuleOnly.testPlayback).toBe(0)

    const reduced = composeInitialStageReveal({ isReduced: true, isRulePassed: false, isTestPassed: false })
    expect(reduced).toEqual(COMPLETE_STAGE_REVEAL)
  })
})
