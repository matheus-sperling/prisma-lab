import { describe, expect, it } from 'vitest'
import { composeSparklineGeometry, composeSparklinePath } from '../app/utils/sparkline'

describe('minigráfico de preço', () => {
  it('cobre a caixa do menor ao maior valor, da esquerda para a direita', () => {
    expect(composeSparklinePath([1, 3, 2], 10, 10, 0)).toBe('M0.0 10.0 L5.0 0.0 L10.0 5.0')
  })

  it('série parada fica no meio e série curta não desenha nada', () => {
    expect(composeSparklinePath([2, 2], 10, 8, 0)).toBe('M0.0 4.0 L10.0 4.0')
    expect(composeSparklinePath([2], 10, 8)).toBe('')
  })
})

describe('geometria completa do minigráfico', () => {
  it('devolve linha, área fechada, linha de abertura e ponto final', () => {
    expect(composeSparklineGeometry([1, 3, 2], 10, 10, 0, 0)).toEqual({
      linePath: 'M0.0 10.0 L5.0 0.0 L10.0 5.0',
      areaPath: 'M0.0 10.0 L5.0 0.0 L10.0 5.0 L10.0 9.0 L0.0 9.0 Z',
      openY: 10,
      lastPoint: { x: 10, y: 5 },
    })
  })

  it('centraliza série parada sem gerar NaN', () => {
    const geometry = composeSparklineGeometry([1, 1, 1], 20, 10, 2, 2)
    expect(geometry).toEqual({
      linePath: 'M2.0 5.0 L10.0 5.0 L18.0 5.0',
      areaPath: 'M2.0 5.0 L10.0 5.0 L18.0 5.0 L18.0 9.0 L2.0 9.0 Z',
      openY: 5,
      lastPoint: { x: 18, y: 5 },
    })
    expect(geometry?.linePath).not.toContain('NaN')
    expect(geometry?.areaPath).not.toContain('NaN')
  })

  it('devolve null para séries curtas ou com valores não finitos', () => {
    expect(composeSparklineGeometry([], 20, 10)).toBeNull()
    expect(composeSparklineGeometry([2], 20, 10)).toBeNull()
    expect(composeSparklineGeometry([1, Number.NaN, 2], 20, 10)).toBeNull()
    expect(composeSparklineGeometry([1, Number.POSITIVE_INFINITY], 20, 10)).toBeNull()
  })
})
