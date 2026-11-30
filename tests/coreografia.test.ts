import { describe, expect, it } from 'vitest'
import { valorContagem, separarDobra, intervaloCascata } from '../app/utils/coreografia'

describe('coreografia', () => {
  it('mantém o intervalo normal em listas curtas e aperta as longas', () => {
    expect(intervaloCascata(0)).toBe(0)
    expect(intervaloCascata(1)).toBe(0)
    expect(intervaloCascata(4)).toBe(0.07)
    expect(intervaloCascata(11)).toBeCloseTo(0.035)
    expect(intervaloCascata(11) * 10).toBeLessThanOrEqual(0.35)
  })

  it('separa os blocos que estão na tela dos que estão abaixo da dobra', () => {
    const blocos = [{ top: 0, bottom: 300 }, { top: 700, bottom: 900 }, { top: 950, bottom: 1200 }]
    const { visiveis, abaixo } = separarDobra(blocos, bloco => bloco, 1000)
    expect(visiveis).toEqual([blocos[0], blocos[1]])
    expect(abaixo).toEqual([blocos[2]])
  })

  it('conta de zero até o alvo exato', () => {
    expect(valorContagem(0, 1234.5)).toBe(0)
    expect(valorContagem(0.5, -200)).toBe(-100)
    expect(valorContagem(1, 1234.5)).toBe(1234.5)
    expect(valorContagem(2, 10)).toBe(10)
    expect(valorContagem(-1, 10)).toBe(0)
  })
})
