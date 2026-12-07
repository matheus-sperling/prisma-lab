import { describe, expect, it } from 'vitest'
import { composeSparklinePath } from '../app/utils/sparkline'

describe('minigráfico de preço', () => {
  it('cobre a caixa do menor ao maior valor, da esquerda para a direita', () => {
    expect(composeSparklinePath([1, 3, 2], 10, 10, 0)).toBe('M0.0 10.0 L5.0 0.0 L10.0 5.0')
  })

  it('série parada fica no meio e série curta não desenha nada', () => {
    expect(composeSparklinePath([2, 2], 10, 8, 0)).toBe('M0.0 4.0 L10.0 4.0')
    expect(composeSparklinePath([2], 10, 8)).toBe('')
  })
})
