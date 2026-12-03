import { describe, expect, it } from 'vitest'
import { getBorderAngle, isActivationKey, PRESS_IN_MS, MAX_PRESS_SHRINK_PX, PRESS_SCALE, getPressKeyframes, getPressScale, getReleaseDelay, getRippleGeometry } from '../app/utils/press'

describe('animação de clique', () => {
  it('Enter aciona botões e links; Espaço só botões e checkboxes', () => {
    expect(isActivationKey('Enter', 'BUTTON')).toBe(true)
    expect(isActivationKey(' ', 'BUTTON')).toBe(true)
    expect(isActivationKey('Enter', 'A')).toBe(true)
    expect(isActivationKey(' ', 'A')).toBe(false)
    expect(isActivationKey(' ', 'DIV', 'option')).toBe(true)
    expect(isActivationKey(' ', 'INPUT')).toBe(true)
    expect(isActivationKey('Enter', 'INPUT')).toBe(false)
    expect(isActivationKey('a', 'BUTTON')).toBe(false)
  })

  it('toque rápido espera o botão terminar de afundar antes de soltar', () => {
    expect(getReleaseDelay(1000, 1030)).toBe(PRESS_IN_MS - 30)
    expect(getReleaseDelay(1000, 1000 + PRESS_IN_MS + 50)).toBe(0)
  })

  it('botão estreito afunda na escala padrão; largo encolhe no máximo alguns pixels', () => {
    expect(getPressScale(120)).toBe(PRESS_SCALE)
    expect(getPressScale(0)).toBe(PRESS_SCALE)
    const wide = 730
    expect(wide * (1 - getPressScale(wide))).toBeCloseTo(MAX_PRESS_SHRINK_PX)
    const peak = Number(getPressKeyframes(wide).pressOut[1]!.scale)
    expect(wide * (peak - 1)).toBeLessThan(MAX_PRESS_SHRINK_PX)
  })

  it('a onda nasce no ponto tocado e cobre o canto mais longe', () => {
    const rect = { left: 100, top: 50, width: 200, height: 40 }
    const { size, left, top } = getRippleGeometry(rect, 110, 60)
    const radius = Math.hypot(190, 30)
    expect(size).toBeCloseTo(radius * 2)
    expect(left).toBeCloseTo(10 - radius)
    expect(top).toBeCloseTo(10 - radius)
  })
})

describe('traço prisma do menu', () => {
  const rect = { left: 0, top: 0, width: 200, height: 40 }

  it('começa no ponto da borda mais próximo do toque', () => {
    expect(getBorderAngle(rect, 100, 5)).toBeCloseTo(0)
    expect(getBorderAngle(rect, 100, 38)).toBeCloseTo(180)
    expect(getBorderAngle(rect, 198, 20)).toBeCloseTo(90)
    expect(getBorderAngle(rect, 2, 20)).toBeCloseTo(270)
  })

  it('fica sempre entre 0 e 360 graus', () => {
    for (const [x, y] of [[10, 5], [190, 35], [40, 39], [0, 0], [250, -10]]) {
      const angle = getBorderAngle(rect, x!, y!)
      expect(angle).toBeGreaterThanOrEqual(0)
      expect(angle).toBeLessThan(360)
    }
  })
})
