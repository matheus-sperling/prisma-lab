import { describe, expect, it } from 'vitest'
import { proximidadeSuperficie, pontoInclinacao } from '../app/composables/useLuzSuperficie'

describe('luz da superfície', () => {
  const retangulo = { left: 100, top: 100, right: 300, bottom: 200 }

  it('fica totalmente acesa com o cursor sobre o painel', () => {
    expect(proximidadeSuperficie(retangulo, 150, 150)).toBe(1)
    expect(proximidadeSuperficie(retangulo, 300, 200)).toBe(1)
  })

  it('esmaece com a distância até a borda mais próxima e apaga depois do alcance', () => {
    expect(proximidadeSuperficie(retangulo, 380, 150, 160)).toBeCloseTo(0.5)
    expect(proximidadeSuperficie(retangulo, 300 + 120, 200 + 160, 160)).toBe(0)
    expect(proximidadeSuperficie(retangulo, 0, 0, 160)).toBeGreaterThan(0)
  })
})

describe('ponto de inclinação', () => {
  const retangulo = { left: 100, top: 100, right: 300, bottom: 200 }

  it('normaliza a posição do cursor dentro do elemento', () => {
    expect(pontoInclinacao(retangulo, 200, 150)).toEqual({ x: 0.5, y: 0.5 })
    expect(pontoInclinacao(retangulo, 100, 100)).toEqual({ x: 0, y: 0 })
    expect(pontoInclinacao(retangulo, 300, 200)).toEqual({ x: 1, y: 1 })
  })

  it('é nulo fora do elemento ou numa caixa vazia', () => {
    expect(pontoInclinacao(retangulo, 99, 150)).toBeNull()
    expect(pontoInclinacao(retangulo, 200, 201)).toBeNull()
    expect(pontoInclinacao({ left: 0, top: 0, right: 0, bottom: 10 }, 0, 5)).toBeNull()
  })
})
