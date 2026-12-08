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
  RULE_DATA_ROWS,
  RULE_BURST_DURATION_SECONDS,
  RULE_BURST_SPEED_PX,
  RULE_DATA_SAMPLES,
  RULE_PLAYBACK_CYCLE_SECONDS,
  RULE_PLAYBACK_FADE_SECONDS,
  RULE_PLAYBACK_HOLD_SECONDS,
  RULE_PLAYBACK_SWEEP_SECONDS,
  RULE_RSI_OVERBOUGHT,
  RULE_RSI_THRESHOLD,
  RULE_ZONE_OVERBOUGHT,
  RULE_ZONE_OVERSOLD,
  TIMELINE_DATA_ROWS,
  TIMELINE_DEMO_BARS,
  TIMELINE_HISTORY_BARS,
  TIMELINE_NOW_U,
  TIMELINE_SLOTS,
  composeBeamAsciiRect,
  composeExampleCloses,
  composeInitialStageReveal,
  composePrismAsciiRect,
  composeRuleAsciiData,
  composeTestTimelineAsciiData,
  getRuleBurst,
  getRulePlaybackFrame,
  type ScreenPoint,
} from '../app/utils/prism-scene/stage-ascii'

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

  it('codifica a zona do RSI no canal A: sobrecompra no início da janela e sobrevenda na compra', () => {
    const rule = composeRuleAsciiData()
    const getZone = (u: number) => {
      const column = Math.round(u * (RULE_DATA_SAMPLES - 1))
      return rule.texels[(RULE_DATA_SAMPLES + column) * 4 + 3]
    }
    expect(getZone(0)).toBe(RULE_ZONE_OVERBOUGHT)
    expect(getZone(rule.signalU)).toBe(RULE_ZONE_OVERSOLD)
    expect(getZone(0.5)).toBe(0)
  })

  it('codifica textura 64×2 RGBA8 válida com flag de sobrevenda coerente e micro-rótulos dentro de [0..1]', () => {
    const rule = composeRuleAsciiData()
    expect(rule.width).toBe(RULE_DATA_SAMPLES)
    expect(rule.height).toBe(RULE_DATA_ROWS)
    expect(rule.texels).toBeInstanceOf(Uint8Array)
    expect(rule.texels.length).toBe(RULE_DATA_SAMPLES * RULE_DATA_ROWS * 4)

    for (let column = 0; column < RULE_DATA_SAMPLES; column++) {
      const row0 = column * 4
      const upper = rule.texels[row0 + 2]!
      const lower = rule.texels[row0 + 3]!
      expect(upper).toBeGreaterThan(lower)
      expect(rule.texels[row0]!).toBeGreaterThanOrEqual(10)
      expect(rule.texels[row0]!).toBeLessThanOrEqual(245)
    }

    const signalColumn = Math.min(RULE_DATA_SAMPLES - 1, Math.max(0, Math.round(rule.signalU * (RULE_DATA_SAMPLES - 1))))
    const row1Signal = (RULE_DATA_SAMPLES + signalColumn) * 4
    // Canal A da linha 1 acende (255) na faixa de sobrevenda do RSI (< 30).
    expect(rule.texels[row1Signal + 3]).toBe(255)
    expect(rule.texels[row1Signal]!).toBeLessThan(Math.round(rule.rsiThresholdNorm * 255))

    expect(rule.labels.map(item => item.text)).toEqual(['EMA(50)', 'RSI(14)', '30', '70', 'VENDA', 'COMPRA'])
    expect(rule.labels.find(item => item.text === 'VENDA')).toMatchObject({ tone: 'red', revealKey: 'sell' })
    expect(rule.labels.find(item => item.text === 'COMPRA')).toMatchObject({ revealKey: 'buy' })
    for (const label of rule.labels) {
      expect(label.u).toBeGreaterThanOrEqual(0)
      expect(label.u).toBeLessThanOrEqual(1)
      expect(label.v).toBeGreaterThanOrEqual(0)
      expect(label.v).toBeLessThanOrEqual(1)
    }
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

describe('dados ASCII da linha do tempo (#teste)', () => {
  it('codifica 22 candles históricos, 2 slots de vão no AGORA e 6 candles Demo em textura 30×2 RGBA8', () => {
    const timeline = composeTestTimelineAsciiData()
    expect(timeline.width).toBe(TIMELINE_SLOTS)
    expect(timeline.height).toBe(TIMELINE_DATA_ROWS)
    expect(timeline.texels.length).toBe(TIMELINE_SLOTS * TIMELINE_DATA_ROWS * 4)
    expect(timeline.nowU).toBeCloseTo(TIMELINE_NOW_U, 6)

    for (let slot = 0; slot < TIMELINE_SLOTS; slot++) {
      const row0 = slot * 4
      const row1 = (TIMELINE_SLOTS + slot) * 4
      const isGap = slot >= TIMELINE_HISTORY_BARS && slot < TIMELINE_SLOTS - TIMELINE_DEMO_BARS
      if (isGap) {
        expect(Array.from(timeline.texels.slice(row0, row0 + 4))).toEqual([0, 0, 0, 0])
        expect(Array.from(timeline.texels.slice(row1, row1 + 4))).toEqual([0, 0, 0, 0])
        continue
      }
      const bodyBottom = timeline.texels[row0]! / 255
      const bodyTop = timeline.texels[row0 + 1]! / 255
      const wickBottom = timeline.texels[row0 + 2]! / 255
      const wickTop = timeline.texels[row0 + 3]! / 255
      expect(timeline.texels[row1]).toBe(255)
      expect(timeline.texels[row1 + 2]).toBe(slot >= TIMELINE_SLOTS - TIMELINE_DEMO_BARS ? 255 : 0)
      expect(wickBottom).toBeGreaterThanOrEqual(0.08)
      expect(wickTop).toBeLessThanOrEqual(0.92)
      expect(bodyBottom).toBeGreaterThanOrEqual(wickBottom - 0.01)
      expect(bodyTop).toBeLessThanOrEqual(wickTop + 0.01)
      expect(bodyTop).toBeGreaterThan(bodyBottom)
    }

    expect(timeline.demoOrders).toHaveLength(2)
    for (const order of timeline.demoOrders) {
      expect(order.u).toBeGreaterThan(timeline.nowU)
      expect(order.u).toBeLessThan(1)
      expect(order.v).toBeGreaterThanOrEqual(0.08)
      expect(order.v).toBeLessThanOrEqual(0.90)
    }
    expect(timeline.labels.map(item => item.text)).toEqual(['BACKTEST', 'AGORA', 'DEMO'])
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
    expect(COMPLETE_STAGE_REVEAL.rulePlayback).toBe(1)
    expect(COMPLETE_STAGE_REVEAL.testOrders).toBe(1)

    expect(HIDDEN_RULE_REVEAL).toEqual({ ruleChart: 0, ruleRsi: 0, ruleEma: 0, ruleSignal: 0, rulePlayback: 0 })
    expect(HIDDEN_TEST_REVEAL).toEqual({ testHistory: 0, testNow: 0, testDemo: 0, testOrders: 0 })

    const freshMotion = composeInitialStageReveal({ isReduced: false, isRulePassed: false, isTestPassed: false })
    expect(freshMotion).toEqual({ ...HIDDEN_RULE_REVEAL, ...HIDDEN_TEST_REVEAL })

    const passedRuleOnly = composeInitialStageReveal({ isReduced: false, isRulePassed: true, isTestPassed: false })
    expect(passedRuleOnly.ruleChart).toBe(1)
    expect(passedRuleOnly.ruleSignal).toBe(1)
    expect(passedRuleOnly.rulePlayback).toBe(1)
    expect(passedRuleOnly.testHistory).toBe(0)
    expect(passedRuleOnly.testDemo).toBe(0)

    const reduced = composeInitialStageReveal({ isReduced: true, isRulePassed: false, isTestPassed: false })
    expect(reduced).toEqual(COMPLETE_STAGE_REVEAL)
  })
})
