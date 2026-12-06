import { describe, expect, it } from 'vitest'
import { CARD_SETTLE_SECONDS, isDeliberateEntry, MAX_CURSOR_SPEED, QUALITY_LEVELS, getCursorVelocity, REVEALED, WAVE_INTERVAL, WAVE_SECONDS, WAVE_SLOTS, SHOCKWAVE_SECONDS, addWave, boxToFabric, getBufferSize, createEmptyWaves, isInside, getNextQualityLevel, getOrbitingLight, getCursorGlow, getRevealAge, getWaveAges, approach, getShockwaveLevel, getTiltDirection, toFabricSpace } from '../app/utils/candle-fabric/model'

describe('modelo do tecido de candles', () => {
  it('soma uma onda nova ao entrar de novo, em vez de reiniciar a que está correndo', () => {
    const ripples = createEmptyWaves()
    expect(getWaveAges(ripples, 5)).toEqual(Array(WAVE_SLOTS).fill(-1))
    expect(addWave(ripples, 1)).toBe(0)
    expect(addWave(ripples, 2)).toBe(1)
    const ages = getWaveAges(ripples, 2.5)
    expect(ages[0]).toBeCloseTo(1.5)
    expect(ages[1]).toBeCloseTo(0.5)
  })

  it('ignora entradas seguidas demais ou sem vaga livre', () => {
    const ripples = createEmptyWaves()
    expect(addWave(ripples, 1)).toBe(0)
    expect(addWave(ripples, 1 + WAVE_INTERVAL / 2)).toBe(-1)
    for (let i = 1; i < WAVE_SLOTS; i++) expect(addWave(ripples, 1 + i * WAVE_INTERVAL)).toBe(i)
    expect(addWave(ripples, 1 + WAVE_SLOTS * WAVE_INTERVAL)).toBe(-1)
    // A primeira se apagou: a vaga dela volta a valer.
    expect(addWave(ripples, 1 + WAVE_SECONDS)).toBe(0)
    expect(getWaveAges(ripples, 1 + WAVE_SECONDS)[0]).toBe(0)
  })

  it('a onda de choque sempre entra e ocupa a vaga mais velha quando todas estão ocupadas', () => {
    const ripples = createEmptyWaves()
    for (let i = 0; i < WAVE_SLOTS; i++) addWave(ripples, i * WAVE_INTERVAL)
    const time = WAVE_SLOTS * WAVE_INTERVAL
    expect(addWave(ripples, time)).toBe(-1)
    expect(addWave(ripples, time, true)).toBe(0)
    expect(getWaveAges(ripples, time)[0]).toBe(0)
  })

  it('mantém a tela de acesso preta até a primeira onda revelar a cor', () => {
    expect(getRevealAge(true, null, 9)).toBe(-1)
    expect(getRevealAge(true, 8, 13)).toBe(5)
    expect(getRevealAge(false, null, 9)).toBe(REVEALED)
  })

  it('a onda de choque sobe rápido e se apaga dentro da própria duração', () => {
    expect(getShockwaveLevel(0)).toBe(0)
    expect(getShockwaveLevel(-1)).toBe(0)
    expect(getShockwaveLevel(0.6)).toBeLessThan(getShockwaveLevel(0.2))
    expect(getShockwaveLevel(SHOCKWAVE_SECONDS)).toBe(0)
    expect(getShockwaveLevel(Number.NaN)).toBe(0)
  })

  it('aproxima do alvo sem passar dele', () => {
    let value = 0
    for (let i = 0; i < 200; i++) {
      value = approach(value, 1, 1 / 60, 0.45)
      expect(value).toBeLessThanOrEqual(1)
    }
    expect(value).toBeGreaterThan(0.99)
    expect(approach(0.3, 1, 0, 0.45)).toBe(0.3)
    expect(approach(0.3, 1, 0.1, 0)).toBe(1)
  })

  it('a qualidade só desce e para no último nível', () => {
    expect(getNextQualityLevel(0, 16)).toBe(0)
    expect(getNextQualityLevel(0, 30)).toBe(1)
    expect(getNextQualityLevel(QUALITY_LEVELS.length - 1, 80)).toBe(QUALITY_LEVELS.length - 1)
  })

  it('limita o buffer de desenho ao orçamento de pixels', () => {
    const size = getBufferSize(3840, 2160, 2, 1, 2.4e6)
    expect(size.width * size.height).toBeLessThanOrEqual(2.4e6 * 1.01)
    expect(size.width / size.height).toBeCloseTo(3840 / 2160, 2)
    expect(getBufferSize(800, 600, 1, 1)).toEqual({ width: 800, height: 600 })
  })

  it('leva o centro da tela à origem do shader, com y para cima', () => {
    expect(toFabricSpace(500, 400, 1000, 800)).toEqual({ x: 0, y: 0 })
    expect(toFabricSpace(500, 0, 1000, 800).y).toBeCloseTo(0.5)
  })

  it('a órbita da luz parada fica dentro da tela', () => {
    for (let t = 0; t < 600; t += 3.7) {
      const { x, y } = getOrbitingLight(t)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(1)
    }
  })

  it('um cartão centrado fica na origem do shader, com tamanho relativo à altura da tela', () => {
    const card = boxToFabric({ left: 400, top: 300, width: 200, height: 200 }, 1000, 800)
    expect(card).toEqual({ x: 0, y: 0, halfWidth: 0.125, halfHeight: 0.125 })
  })

  it('detecta o cursor sobre o cartão e inclina na direção dele, dentro dos limites', () => {
    const box = { left: 100, top: 100, width: 200, height: 100 }
    expect(isInside(box, 150, 150)).toBe(true)
    expect(isInside(box, 99, 150)).toBe(false)
    expect(getTiltDirection(box, 200, 150)).toEqual({ x: 0, y: 0 })
    expect(getTiltDirection(box, 300, 100)).toEqual({ x: 1, y: -1 })
    expect(getTiltDirection(box, 900, 900)).toEqual({ x: 1, y: 1 })
  })
})

describe('mira do cursor', () => {
  it('mostra a mira de gráfico enquanto o mouse está na janela', () => {
    let glow = 0
    glow = getCursorGlow(glow, true, 1 / 60)
    // Acende em fade, não de uma vez.
    expect(glow).toBeLessThan(0.1)
    for (let i = 0; i < 90; i++) glow = getCursorGlow(glow, true, 1 / 60)
    expect(glow).toBeGreaterThan(0.95)
    expect(glow).toBeLessThanOrEqual(1)
    const displayed = glow
    glow = getCursorGlow(glow, false, 1 / 60)
    expect(glow).toBeLessThan(displayed)
    for (let i = 0; i < 300; i++) glow = getCursorGlow(glow, false, 1 / 60)
    expect(glow).toBeGreaterThanOrEqual(0)
    expect(glow).toBeLessThan(0.01)
  })

  it('a velocidade do cursor fica parada quando o mouse não se mexe', () => {
    const point = { x: 0.2, y: -0.1 }
    expect(getCursorVelocity({ x: 0, y: 0 }, point, point, 1 / 60)).toEqual({ x: 0, y: 0 })
  })

  it('com movimento constante a velocidade converge para a real', () => {
    let velocity = { x: 0, y: 0 }
    let position = { x: 0, y: 0 }
    for (let i = 0; i < 120; i++) {
      const next = { x: position.x + 0.5 / 60, y: position.y - 0.25 / 60 }
      velocity = getCursorVelocity(velocity, position, next, 1 / 60)
      position = next
    }
    expect(velocity.x).toBeCloseTo(0.5, 3)
    expect(velocity.y).toBeCloseTo(-0.25, 3)
  })

  it('sem tempo decorrido a velocidade não muda', () => {
    const previous = { x: 0.3, y: 0.1 }
    expect(getCursorVelocity(previous, { x: 0, y: 0 }, { x: 1, y: 1 }, 0)).toEqual(previous)
  })

  it('um salto brusco não passa da velocidade máxima', () => {
    let velocity = { x: 0, y: 0 }
    for (let i = 0; i < 60; i++) velocity = getCursorVelocity(velocity, { x: 0, y: 0 }, { x: 10, y: 0 }, 1 / 60)
    expect(Math.hypot(velocity.x, velocity.y)).toBeLessThanOrEqual(MAX_CURSOR_SPEED + 1e-9)
    expect(velocity.x).toBeCloseTo(MAX_CURSOR_SPEED, 2)
  })

  it('com o mouse parado a velocidade decai até zero', () => {
    let velocity = { x: 1, y: -1 }
    const point = { x: 0, y: 0 }
    for (let i = 0; i < 120; i++) velocity = getCursorVelocity(velocity, point, point, 1 / 60)
    expect(Math.hypot(velocity.x, velocity.y)).toBeLessThan(1e-3)
  })
})

describe('gesto que revela a tela de acesso', () => {
  const settled = CARD_SETTLE_SECONDS + 0.1

  it('não revela quando o cartão rola para baixo de um cursor parado', () => {
    expect(isDeliberateEntry({ isInsideCard: true, pointerIdleSeconds: 3, cardIdleSeconds: 0 })).toBe(false)
    expect(isDeliberateEntry({ isInsideCard: true, pointerIdleSeconds: 3, cardIdleSeconds: settled })).toBe(false)
  })

  it('revela quando o mouse se mexe para dentro do cartão já parado', () => {
    expect(isDeliberateEntry({ isInsideCard: true, pointerIdleSeconds: 0.016, cardIdleSeconds: settled })).toBe(true)
  })

  it('não revela com o mouse mexendo enquanto o cartão ainda anda ou acabou de parar', () => {
    expect(isDeliberateEntry({ isInsideCard: true, pointerIdleSeconds: 0, cardIdleSeconds: 0 })).toBe(false)
    expect(isDeliberateEntry({ isInsideCard: true, pointerIdleSeconds: 0, cardIdleSeconds: CARD_SETTLE_SECONDS - 0.1 })).toBe(false)
  })

  it('não revela com o mouse mexendo fora do cartão', () => {
    expect(isDeliberateEntry({ isInsideCard: false, pointerIdleSeconds: 0, cardIdleSeconds: settled })).toBe(false)
  })
})
