import { describe, expect, it } from 'vitest'
import { anguloBorda, ehTeclaAtivacao, MS_AFUNDAR, PX_MAXIMO_AFUNDAR, ESCALA_PRESSAO, quadrosPressao, escalaPressao, atrasoSoltura, geometriaOnda } from '../app/utils/pressao'

describe('animação de clique', () => {
  it('Enter aciona botões e links; Espaço só botões e checkboxes', () => {
    expect(ehTeclaAtivacao('Enter', 'BUTTON')).toBe(true)
    expect(ehTeclaAtivacao(' ', 'BUTTON')).toBe(true)
    expect(ehTeclaAtivacao('Enter', 'A')).toBe(true)
    expect(ehTeclaAtivacao(' ', 'A')).toBe(false)
    expect(ehTeclaAtivacao(' ', 'DIV', 'option')).toBe(true)
    expect(ehTeclaAtivacao(' ', 'INPUT')).toBe(true)
    expect(ehTeclaAtivacao('Enter', 'INPUT')).toBe(false)
    expect(ehTeclaAtivacao('a', 'BUTTON')).toBe(false)
  })

  it('toque rápido espera o botão terminar de afundar antes de soltar', () => {
    expect(atrasoSoltura(1000, 1030)).toBe(MS_AFUNDAR - 30)
    expect(atrasoSoltura(1000, 1000 + MS_AFUNDAR + 50)).toBe(0)
  })

  it('botão estreito afunda na escala padrão; largo encolhe no máximo alguns pixels', () => {
    expect(escalaPressao(120)).toBe(ESCALA_PRESSAO)
    expect(escalaPressao(0)).toBe(ESCALA_PRESSAO)
    const largo = 730
    expect(largo * (1 - escalaPressao(largo))).toBeCloseTo(PX_MAXIMO_AFUNDAR)
    const pico = Number(quadrosPressao(largo).voltar[1]!.scale)
    expect(largo * (pico - 1)).toBeLessThan(PX_MAXIMO_AFUNDAR)
  })

  it('a onda nasce no ponto tocado e cobre o canto mais longe', () => {
    const retangulo = { left: 100, top: 50, width: 200, height: 40 }
    const { tamanho, esquerda, topo } = geometriaOnda(retangulo, 110, 60)
    const raio = Math.hypot(190, 30)
    expect(tamanho).toBeCloseTo(raio * 2)
    expect(esquerda).toBeCloseTo(10 - raio)
    expect(topo).toBeCloseTo(10 - raio)
  })
})

describe('traço prisma do menu', () => {
  const retangulo = { left: 0, top: 0, width: 200, height: 40 }

  it('começa no ponto da borda mais próximo do toque', () => {
    expect(anguloBorda(retangulo, 100, 5)).toBeCloseTo(0)
    expect(anguloBorda(retangulo, 100, 38)).toBeCloseTo(180)
    expect(anguloBorda(retangulo, 198, 20)).toBeCloseTo(90)
    expect(anguloBorda(retangulo, 2, 20)).toBeCloseTo(270)
  })

  it('fica sempre entre 0 e 360 graus', () => {
    for (const [x, y] of [[10, 5], [190, 35], [40, 39], [0, 0], [250, -10]]) {
      const angulo = anguloBorda(retangulo, x!, y!)
      expect(angulo).toBeGreaterThanOrEqual(0)
      expect(angulo).toBeLessThan(360)
    }
  })
})
