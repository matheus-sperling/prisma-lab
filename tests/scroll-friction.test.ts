import { describe, expect, it } from 'vitest'
import { FRICTION_CORE, FRICTION_REACH, MIN_SCROLL_FRICTION, getScrollFriction } from '../app/utils/scroll-friction'

const VIEWPORT = 1000
const ANCHORS = [1000, 2000, 3000]

describe('freio da rolagem na landing', () => {
  it('no ponto ideal de uma parada a roda rende o mínimo', () => {
    expect(getScrollFriction(2000, ANCHORS, VIEWPORT)).toBe(MIN_SCROLL_FRICTION)
    expect(getScrollFriction(2000 + FRICTION_CORE * VIEWPORT, ANCHORS, VIEWPORT)).toBe(MIN_SCROLL_FRICTION)
  })

  it('longe das paradas a rolagem é normal', () => {
    expect(getScrollFriction(2500, ANCHORS, VIEWPORT)).toBe(1)
    expect(getScrollFriction(2000 + FRICTION_REACH * VIEWPORT, ANCHORS, VIEWPORT)).toBe(1)
    expect(getScrollFriction(0, ANCHORS, VIEWPORT)).toBe(1)
  })

  it('o freio solta aos poucos ao se afastar', () => {
    const values = [.15, .2, .25, .3, .35, .4].map(offset => getScrollFriction(2000 + offset * VIEWPORT, ANCHORS, VIEWPORT))
    for (const [index, value] of values.entries()) {
      expect(value).toBeGreaterThan(MIN_SCROLL_FRICTION)
      expect(value).toBeLessThan(1)
      if (index) expect(value).toBeGreaterThan(values[index - 1]!)
    }
  })

  it('freia igual chegando por cima ou por baixo', () => {
    expect(getScrollFriction(1750, ANCHORS, VIEWPORT)).toBeCloseTo(getScrollFriction(2250, ANCHORS, VIEWPORT))
  })

  it('sem paradas medidas, não freia', () => {
    expect(getScrollFriction(2000, [], VIEWPORT)).toBe(1)
    expect(getScrollFriction(2000, ANCHORS, 0)).toBe(1)
  })
})
