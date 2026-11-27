import { describe, expect, it } from 'vitest'
import { isActivationKey, PRESS_IN_MS, releaseDelay, rippleGeometry } from '../app/utils/press'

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
    expect(releaseDelay(1000, 1030)).toBe(PRESS_IN_MS - 30)
    expect(releaseDelay(1000, 1000 + PRESS_IN_MS + 50)).toBe(0)
  })

  it('a onda nasce no ponto tocado e cobre o canto mais longe', () => {
    const rect = { left: 100, top: 50, width: 200, height: 40 }
    const { size, left, top } = rippleGeometry(rect, 110, 60)
    const radius = Math.hypot(190, 30)
    expect(size).toBeCloseTo(radius * 2)
    expect(left).toBeCloseTo(10 - radius)
    expect(top).toBeCloseTo(10 - radius)
  })
})
