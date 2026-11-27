import { describe, expect, it } from 'vitest'
import { countUpValue, splitFold, staggerFor } from '../app/utils/choreography'

describe('choreography', () => {
  it('keeps the regular stagger for short lists and tightens long ones', () => {
    expect(staggerFor(0)).toBe(0)
    expect(staggerFor(1)).toBe(0)
    expect(staggerFor(4)).toBe(0.07)
    expect(staggerFor(11)).toBeCloseTo(0.035)
    expect(staggerFor(11) * 10).toBeLessThanOrEqual(0.35)
  })

  it('splits blocks into the ones on screen and the ones below the fold', () => {
    const blocks = [{ top: 0, bottom: 300 }, { top: 700, bottom: 900 }, { top: 950, bottom: 1200 }]
    const { visible, below } = splitFold(blocks, block => block, 1000)
    expect(visible).toEqual([blocks[0], blocks[1]])
    expect(below).toEqual([blocks[2]])
  })

  it('counts from zero to the exact target', () => {
    expect(countUpValue(0, 1234.5)).toBe(0)
    expect(countUpValue(0.5, -200)).toBe(-100)
    expect(countUpValue(1, 1234.5)).toBe(1234.5)
    expect(countUpValue(2, 10)).toBe(10)
    expect(countUpValue(-1, 10)).toBe(0)
  })
})
