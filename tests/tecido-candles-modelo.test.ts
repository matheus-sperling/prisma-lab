import { describe, expect, it } from 'vitest'
import { MODO, QUALIDADE, REVELADO, INTERVALO_ONDA, SEGUNDOS_ONDA, VAGAS_ONDA, SEGUNDOS_CHOQUE, adicionarOnda, caixaParaTecido, tamanhoBuffer, ondasVazias, temHolofote, intensidadePara, estaDentro, proximaQualidade, orbitarLuz, brilhoCursor, idadeRevelacao, idadesOndas, aproximar, nivelChoque, inclinarPara, paraEspacoTecido } from '../app/utils/tecido-candles/modelo'

describe('modelo do tecido de candles', () => {
  it('soma uma onda nova ao entrar de novo, em vez de reiniciar a que está correndo', () => {
    const ondas = ondasVazias()
    expect(idadesOndas(ondas, 5)).toEqual(Array(VAGAS_ONDA).fill(-1))
    expect(adicionarOnda(ondas, 1)).toBe(0)
    expect(adicionarOnda(ondas, 2)).toBe(1)
    const idades = idadesOndas(ondas, 2.5)
    expect(idades[0]).toBeCloseTo(1.5)
    expect(idades[1]).toBeCloseTo(0.5)
  })

  it('ignora entradas seguidas demais ou sem vaga livre', () => {
    const ondas = ondasVazias()
    expect(adicionarOnda(ondas, 1)).toBe(0)
    expect(adicionarOnda(ondas, 1 + INTERVALO_ONDA / 2)).toBe(-1)
    for (let i = 1; i < VAGAS_ONDA; i++) expect(adicionarOnda(ondas, 1 + i * INTERVALO_ONDA)).toBe(i)
    expect(adicionarOnda(ondas, 1 + VAGAS_ONDA * INTERVALO_ONDA)).toBe(-1)
    // A primeira se apagou: a vaga dela volta a valer.
    expect(adicionarOnda(ondas, 1 + SEGUNDOS_ONDA)).toBe(0)
    expect(idadesOndas(ondas, 1 + SEGUNDOS_ONDA)[0]).toBe(0)
  })

  it('a onda de choque sempre entra e ocupa a vaga mais velha quando todas estão ocupadas', () => {
    const ondas = ondasVazias()
    for (let i = 0; i < VAGAS_ONDA; i++) adicionarOnda(ondas, i * INTERVALO_ONDA)
    const tempo = VAGAS_ONDA * INTERVALO_ONDA
    expect(adicionarOnda(ondas, tempo)).toBe(-1)
    expect(adicionarOnda(ondas, tempo, true)).toBe(0)
    expect(idadesOndas(ondas, tempo)[0]).toBe(0)
  })

  it('mantém a tela de acesso preta até a primeira onda revelar a cor', () => {
    expect(idadeRevelacao(true, null, 9)).toBe(-1)
    expect(idadeRevelacao(true, 8, 13)).toBe(5)
    expect(idadeRevelacao(false, null, 9)).toBe(REVELADO)
  })

  it('a onda de choque sobe rápido e se apaga dentro da própria duração', () => {
    expect(nivelChoque(0)).toBe(0)
    expect(nivelChoque(-1)).toBe(0)
    expect(nivelChoque(0.08)).toBeGreaterThan(0.8)
    expect(nivelChoque(0.6)).toBeLessThan(nivelChoque(0.2))
    expect(nivelChoque(SEGUNDOS_CHOQUE)).toBe(0)
    expect(nivelChoque(Number.NaN)).toBe(0)
  })

  it('o fundo do app é mais calmo que o das telas de acesso', () => {
    expect(intensidadePara('acesso')).toBe(MODO.acesso)
    expect(intensidadePara('app')).toBeLessThan(intensidadePara('acesso'))
  })

  it('aproxima do alvo sem passar dele', () => {
    let valor = 0
    for (let i = 0; i < 200; i++) {
      valor = aproximar(valor, 1, 1 / 60, 0.45)
      expect(valor).toBeLessThanOrEqual(1)
    }
    expect(valor).toBeGreaterThan(0.99)
    expect(aproximar(0.3, 1, 0, 0.45)).toBe(0.3)
    expect(aproximar(0.3, 1, 0.1, 0)).toBe(1)
  })

  it('a qualidade só desce e para no último nível', () => {
    expect(proximaQualidade(0, 16)).toBe(0)
    expect(proximaQualidade(0, 30)).toBe(1)
    expect(proximaQualidade(QUALIDADE.length - 1, 80)).toBe(QUALIDADE.length - 1)
  })

  it('limita o buffer de desenho ao orçamento de pixels', () => {
    const tamanho = tamanhoBuffer(3840, 2160, 2, 1, 2.4e6)
    expect(tamanho.largura * tamanho.altura).toBeLessThanOrEqual(2.4e6 * 1.01)
    expect(tamanho.largura / tamanho.altura).toBeCloseTo(3840 / 2160, 2)
    expect(tamanhoBuffer(800, 600, 1, 1)).toEqual({ largura: 800, altura: 600 })
  })

  it('leva o centro da tela à origem do shader, com y para cima', () => {
    expect(paraEspacoTecido(500, 400, 1000, 800)).toEqual({ x: 0, y: 0 })
    expect(paraEspacoTecido(500, 0, 1000, 800).y).toBeCloseTo(0.5)
  })

  it('a órbita da luz parada fica dentro da tela', () => {
    for (let t = 0; t < 600; t += 3.7) {
      const { x, y } = orbitarLuz(t)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(1)
    }
  })

  it('um cartão centrado fica na origem do shader, com tamanho relativo à altura da tela', () => {
    const cartao = caixaParaTecido({ left: 400, top: 300, width: 200, height: 200 }, 1000, 800)
    expect(cartao).toEqual({ x: 0, y: 0, meiaLargura: 0.125, meiaAltura: 0.125 })
  })

  it('detecta o cursor sobre o cartão e inclina na direção dele, dentro dos limites', () => {
    const caixa = { left: 100, top: 100, width: 200, height: 100 }
    expect(estaDentro(caixa, 150, 150)).toBe(true)
    expect(estaDentro(caixa, 99, 150)).toBe(false)
    expect(inclinarPara(caixa, 200, 150)).toEqual({ x: 0, y: 0 })
    expect(inclinarPara(caixa, 300, 100)).toEqual({ x: 1, y: -1 })
    expect(inclinarPara(caixa, 900, 900)).toEqual({ x: 1, y: 1 })
  })
})

describe('holofote', () => {
  it('só segue o mouse na tela de acesso', () => {
    expect(temHolofote('acesso')).toBe(true)
    expect(temHolofote('app')).toBe(false)
  })

  it('mostra a mira de gráfico enquanto o mouse está na janela', () => {
    let brilho = 0
    for (let i = 0; i < 60; i++) brilho = brilhoCursor(brilho, true, 1 / 60)
    expect(brilho).toBeGreaterThan(0.95)
    expect(brilho).toBeLessThanOrEqual(1)
    const exibido = brilho
    brilho = brilhoCursor(brilho, false, 1 / 60)
    expect(brilho).toBeLessThan(exibido)
    for (let i = 0; i < 300; i++) brilho = brilhoCursor(brilho, false, 1 / 60)
    expect(brilho).toBeGreaterThanOrEqual(0)
    expect(brilho).toBeLessThan(0.01)
  })
})
