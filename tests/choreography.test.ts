import { describe, expect, it } from 'vitest'
import { getCountValue, splitAtFold, getStaggerInterval } from '../app/utils/choreography-timing'

describe('choreography', () => {
  it('mantém o intervalo normal em listas curtas e aperta as longas', () => {
    expect(getStaggerInterval(0)).toBe(0)
    expect(getStaggerInterval(1)).toBe(0)
    expect(getStaggerInterval(4)).toBe(getStaggerInterval(3))
    expect(getStaggerInterval(11)).toBeLessThan(getStaggerInterval(4))
    expect(getStaggerInterval(11) * 10).toBeLessThanOrEqual(0.35)
  })

  it('separa os blocos que estão na tela dos que estão abaixo da dobra', () => {
    const blocks = [{ top: 0, bottom: 300 }, { top: 700, bottom: 900 }, { top: 950, bottom: 1200 }]
    const { visible, below } = splitAtFold(blocks, block => block, 1000)
    expect(visible).toEqual([blocks[0], blocks[1]])
    expect(below).toEqual([blocks[2]])
  })

  it('conta de zero até o alvo exato', () => {
    expect(getCountValue(0, 1234.5)).toBe(0)
    expect(getCountValue(0.5, -200)).toBe(-100)
    expect(getCountValue(1, 1234.5)).toBe(1234.5)
    expect(getCountValue(2, 10)).toBe(10)
    expect(getCountValue(-1, 10)).toBe(0)
  })
})
