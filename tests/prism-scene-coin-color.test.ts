import { describe, expect, it } from 'vitest'
import { NEUTRAL_COIN_COLOR, getCoinColor } from '../app/utils/prism-scene/model'

/** Ícone falso: lista de pixels [r, g, b, a] (0..255) repetidos `count` vezes cada. */
function composeIcon(...pixels: [number, number, number, number, number][]) {
  return new Uint8ClampedArray(pixels.flatMap(([red, green, blue, alpha, count]) => Array.from({ length: count }, () => [red, green, blue, alpha]).flat()))
}

describe('cor das fichas das moedas', () => {
  it('pega a cor do ícone, ignorando letras brancas e o fundo transparente', () => {
    const [red, green, blue] = getCoinColor(composeIcon([247, 147, 26, 255, 60], [255, 255, 255, 255, 30], [0, 0, 0, 0, 100]))
    expect(red).toBeCloseTo(247 / 255, 2)
    expect(green).toBeCloseTo(147 / 255, 2)
    expect(blue).toBeCloseTo(26 / 255, 2)
  })

  it('fica com o cinza num ícone sem cor', () => {
    const [red, green, blue] = getCoinColor(composeIcon([150, 150, 150, 255, 50]))
    expect(red).toBeCloseTo(green, 5)
    expect(green).toBeCloseTo(blue, 5)
  })

  it('volta à cor neutra sem nenhum pixel opaco', () => {
    expect(getCoinColor(composeIcon([0, 0, 0, 0, 20]))).toEqual(NEUTRAL_COIN_COLOR)
  })

  it('clareia moedas escuras sem perder o matiz', () => {
    const [red, green, blue] = getCoinColor(composeIcon([40, 10, 90, 255, 40]))
    expect(0.2126 * red + 0.7152 * green + 0.0722 * blue).toBeGreaterThanOrEqual(0.319)
    expect(blue).toBeGreaterThan(red)
    expect(red).toBeGreaterThan(green)
  })
})
