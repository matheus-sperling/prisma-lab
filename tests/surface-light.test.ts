import { describe, expect, it } from 'vitest'
import { getSurfaceProximity, getTiltPoint } from '../app/composables/useSurfaceLight'

describe('luz da superfície', () => {
  const rect = { left: 100, top: 100, right: 300, bottom: 200 }

  it('fica totalmente acesa com o cursor sobre o painel', () => {
    expect(getSurfaceProximity(rect, 150, 150)).toBe(1)
    expect(getSurfaceProximity(rect, 300, 200)).toBe(1)
  })

  it('esmaece com a distância até a borda mais próxima e apaga depois do alcance', () => {
    expect(getSurfaceProximity(rect, 380, 150, 160)).toBeCloseTo(0.5)
    expect(getSurfaceProximity(rect, 300 + 120, 200 + 160, 160)).toBe(0)
    expect(getSurfaceProximity(rect, 0, 0, 160)).toBeGreaterThan(0)
  })
})

describe('ponto de inclinação', () => {
  const rect = { left: 100, top: 100, right: 300, bottom: 200 }

  it('normaliza a posição do cursor dentro do elemento', () => {
    expect(getTiltPoint(rect, 200, 150)).toEqual({ x: 0.5, y: 0.5 })
    expect(getTiltPoint(rect, 100, 100)).toEqual({ x: 0, y: 0 })
    expect(getTiltPoint(rect, 300, 200)).toEqual({ x: 1, y: 1 })
  })

  it('é nulo fora do elemento ou numa caixa vazia', () => {
    expect(getTiltPoint(rect, 99, 150)).toBeNull()
    expect(getTiltPoint(rect, 200, 201)).toBeNull()
    expect(getTiltPoint({ left: 0, top: 0, right: 0, bottom: 10 }, 0, 5)).toBeNull()
  })
})
