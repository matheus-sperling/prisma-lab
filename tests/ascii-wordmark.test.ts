import { describe, expect, it } from 'vitest'
import { ASCII_WORDMARK } from '../app/utils/ascii-wordmark'
import { evaluateChromeLuminance, evaluateLiquidWave, getPrismGlyphColor, getPrismGlyphSpec } from '../app/utils/ascii-wordmark-renderer'

describe('getPrismGlyphSpec', () => {
  it('desenha ponto quando a energia está abaixo do limiar dos traços', () => {
    const glyph = getPrismGlyphSpec(0.2, 0.3, 1, 0)
    expect(glyph.kind).toBe('dot')
    expect(glyph.size).toBeGreaterThan(0.1)
  })

  it('arredonda o traço direcional em passos de 45 graus seguindo o fluxo', () => {
    const horizontal = getPrismGlyphSpec(0.5, 0.6, 0.98, 0.1)
    expect(horizontal.kind).toBe('dash')
    expect(Math.abs(horizontal.directionX)).toBeCloseTo(1, 5)
    expect(Math.abs(horizontal.directionY)).toBeCloseTo(0, 5)

    const diagonal = getPrismGlyphSpec(0.5, 0.6, 0.7, 0.72)
    expect(diagonal.kind).toBe('dash')
    expect(Math.abs(diagonal.directionX)).toBeCloseTo(Math.SQRT1_2, 5)
    expect(Math.abs(diagonal.directionY)).toBeCloseTo(Math.SQRT1_2, 5)
  })

  it('sobe para cruz e estrela nas altas luzes do cromo', () => {
    expect(getPrismGlyphSpec(0.8, 0.84, 1, 0).kind).toBe('cross')
    expect(getPrismGlyphSpec(0.95, 0.95, 1, 0).kind).toBe('star')
  })
})

describe('ondas líquidas e cromo do letreiro', () => {
  it('varia altura e inclinação ao longo do tempo e da posição', () => {
    const start = evaluateLiquidWave(0.5, -0.3, 0)
    const later = evaluateLiquidWave(0.5, -0.3, 1.5)
    expect(start.height).not.toBeCloseTo(later.height, 3)
    expect(start.gradientX).not.toBeCloseTo(later.gradientX, 3)
  })

  it('mantém luminância dentro de 0..1 e colore sombras em cromo frio e altas luzes em verde-claro', () => {
    const shadow = evaluateChromeLuminance(0, 0, 1)
    const tilted = evaluateChromeLuminance(0.35, 0.25, Math.sqrt(1 - 0.35 * 0.35 - 0.25 * 0.25))
    expect(shadow).toBeGreaterThan(0.04)
    expect(shadow).toBeLessThanOrEqual(1)
    expect(tilted).toBeGreaterThan(0.04)
    expect(tilted).toBeLessThanOrEqual(1)

    const lowColor = getPrismGlyphColor(0.2, 0)
    const highColor = getPrismGlyphColor(0.9, 0)
    expect(lowColor).toMatch(/^rgb\(/)
    expect(highColor).toMatch(/^rgb\(/)
    expect(lowColor).not.toBe(highColor)
  })
})

describe('ASCII_WORDMARK', () => {
  it('não tem espaço no fim das linhas nem caracteres fora do alfabeto do letreiro', () => {
    for (const line of ASCII_WORDMARK.split('\n')) expect(line).toBe(line.trimEnd())
    expect(ASCII_WORDMARK).toMatch(/^[ .,'"\-~:;=+*xoO#%@\n]+$/)
  })
})
