import { describe, expect, it } from 'vitest'
import { ema, rsi } from '../shared/engine/indicators'
import {
  RULE_PRICE_BOX,
  RULE_RSI_BOX,
  RULE_RSI_THRESHOLD,
  RULE_STAGE_HEIGHT,
  RULE_STAGE_WIDTH,
  TIMELINE_HEIGHT,
  TIMELINE_WIDTH,
  composeExampleCloses,
  composeRuleIllustration,
  composeTestTimeline,
  composeFaceMatrix,
  composeTimelineTransform,
  TIMELINE_MAX_ANGLE,
} from '../app/utils/rule-illustration'
import { RAY_EXIT_RATIO } from '../app/utils/prism-scene/model'

/** Largura do triângulo da face na altura `y` do SVG (ápice em y = 0, base em y = altura). */
const getHalfWidthAt = (y: number) => RULE_STAGE_WIDTH / 2 * y / RULE_STAGE_HEIGHT
const isInsideTriangle = (x: number, y: number) => y >= 0 && y <= RULE_STAGE_HEIGHT && Math.abs(x - RULE_STAGE_WIDTH / 2) <= getHalfWidthAt(y)

describe('ilustração da regra', () => {
  it('é a mesma em todo carregamento', () => {
    expect(composeExampleCloses()).toEqual(composeExampleCloses())
  })

  it('dispara a regra de exemplo de verdade: RSI(14) < 30 com o preço acima da EMA(50)', () => {
    const closes = composeExampleCloses()
    const emaValues = ema(closes, 50)
    const rsiValues = rsi(closes, 14)
    const illustration = composeRuleIllustration(RAY_EXIT_RATIO)
    const index = closes.length - 30 + illustration.signalIndex
    expect(illustration.signalIndex).toBeGreaterThan(14)
    expect(rsiValues[index]!).toBeLessThan(RULE_RSI_THRESHOLD)
    expect(closes[index]!).toBeGreaterThan(emaValues[index]!)
    // Na tela, o preço fica acima da EMA (y menor) e o RSI abaixo da linha do 30 (y maior).
    expect(illustration.signalPoint.y).toBeLessThan(illustration.signalEmaPoint.y)
    expect(illustration.signalRsiPoint.y).toBeGreaterThan(illustration.rsiThresholdY)
    expect(illustration.rsiLowPath).not.toBe('')
  })

  it('encaixa o gráfico e o RSI por dentro do triângulo da face', () => {
    for (const box of [RULE_PRICE_BOX, RULE_RSI_BOX]) {
      expect(isInsideTriangle(box.left, box.top)).toBe(true)
      expect(isInsideTriangle(box.right, box.top)).toBe(true)
      expect(isInsideTriangle(box.left, box.bottom)).toBe(true)
      expect(isInsideTriangle(box.right, box.bottom)).toBe(true)
    }
  })

  it('põe o ponto de saída na face direita, onde o leque nasce', () => {
    const { exitPoint } = composeRuleIllustration(RAY_EXIT_RATIO)
    expect(exitPoint.x - RULE_STAGE_WIDTH / 2).toBeCloseTo(getHalfWidthAt(exitPoint.y))
  })
})

describe('linha do tempo do teste', () => {
  it('separa o histórico da Demo no agora e cabe no SVG', () => {
    const timeline = composeTestTimeline()
    expect(timeline.historyCandles.every(candle => candle.x < timeline.nowX)).toBe(true)
    expect(timeline.demoCandles.every(candle => candle.x > timeline.nowX)).toBe(true)
    for (const candle of [...timeline.historyCandles, ...timeline.demoCandles]) {
      expect(candle.wickTop).toBeGreaterThanOrEqual(0)
      expect(candle.wickBottom).toBeLessThanOrEqual(TIMELINE_HEIGHT)
      expect(candle.x + candle.width / 2).toBeLessThanOrEqual(TIMELINE_WIDTH)
    }
    for (const mark of [...timeline.backtestMarks, ...timeline.demoOrders]) {
      expect(mark.y).toBeGreaterThan(0)
      expect(mark.y).toBeLessThan(TIMELINE_HEIGHT)
    }
    expect(timeline.demoOrders.every(order => order.x > timeline.nowX)).toBe(true)
  })
})

describe('encaixe sobre a cena', () => {
  const applyMatrix = (matrix: string, x: number, y: number) => {
    const [a, b, c, d, e, f] = matrix.slice(7, -1).split(', ').map(Number) as [number, number, number, number, number, number]
    return { x: a * x + c * y + e, y: b * x + d * y + f }
  }

  it('leva os cantos do SVG da regra aos cantos projetados da face', () => {
    const apex = { x: 700, y: 120 }, bottomLeft = { x: 420, y: 640 }, bottomRight = { x: 1010, y: 610 }
    const matrix = composeFaceMatrix(apex, bottomLeft, bottomRight)
    const corners = [applyMatrix(matrix, RULE_STAGE_WIDTH / 2, 0), applyMatrix(matrix, 0, RULE_STAGE_HEIGHT), applyMatrix(matrix, RULE_STAGE_WIDTH, RULE_STAGE_HEIGHT)]
    for (const [corner, expected] of [[corners[0]!, apex], [corners[1]!, bottomLeft], [corners[2]!, bottomRight]] as const) {
      expect(corner.x).toBeCloseTo(expected.x, 1)
      expect(corner.y).toBeCloseTo(expected.y, 1)
    }
  })

  it('limita o giro da linha do tempo e a mantém dentro da tela', () => {
    expect(composeTimelineTransform({ x: 800, y: 400 }, { x: 801, y: 500 }, 1440, 900)).toContain(`rotate(${TIMELINE_MAX_ANGLE.toFixed(4)}rad)`)
    expect(composeTimelineTransform({ x: 1430, y: 5 }, { x: 1500, y: 5 }, 1440, 900)).toBe(`translate(${1440 - 20 - TIMELINE_WIDTH}.0px, 20.0px) rotate(0.0000rad)`)
  })
})
