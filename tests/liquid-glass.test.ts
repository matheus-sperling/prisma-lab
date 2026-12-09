import { describe, expect, it } from 'vitest'
import {
  BEZEL_WIDTH,
  REFRACTIVE_INDEX,
  composeDisplacementMap,
  composeSpecularMap,
  getRefractionOffset,
  getSurfaceHeight,
} from '../app/utils/liquid-glass'

function getPixel(data: Uint8ClampedArray, width: number, x: number, y: number) {
  const offset = (y * width + x) * 4
  return [data[offset]!, data[offset + 1]!, data[offset + 2]!, data[offset + 3]!]
}

describe('perfil da lente', () => {
  it('sobe de 0 na borda até 1 no fim da faixa curva', () => {
    expect(getSurfaceHeight(0)).toBe(0)
    expect(getSurfaceHeight(BEZEL_WIDTH)).toBe(1)
    expect(getSurfaceHeight(BEZEL_WIDTH * 3)).toBe(1)
    expect(getSurfaceHeight(BEZEL_WIDTH / 2)).toBeGreaterThan(.5)
  })

  it('não desvia a luz no miolo plano e desvia mais perto da borda', () => {
    expect(getRefractionOffset(BEZEL_WIDTH * 2)).toBe(0)
    const nearEdge = getRefractionOffset(BEZEL_WIDTH * .1)
    const nearCenter = getRefractionOffset(BEZEL_WIDTH * .9)
    expect(Number.isFinite(getRefractionOffset(0))).toBe(true)
    expect(nearEdge).toBeGreaterThan(nearCenter)
    expect(nearCenter).toBeGreaterThanOrEqual(0)
  })

  it('usa o índice de refração da água', () => {
    expect(REFRACTIVE_INDEX).toBe(1.33)
  })
})

describe('mapa de deslocamento', () => {
  const width = 120
  const height = 80
  const map = composeDisplacementMap({ width, height, radius: 12 })

  it('tem um pixel RGBA por pixel do cartão e escala positiva', () => {
    expect(map.data.length).toBe(width * height * 4)
    expect(map.scale).toBeGreaterThan(0)
  })

  it('deixa o miolo parado', () => {
    expect(getPixel(map.data, width, 60, 40).slice(0, 2)).toEqual([128, 128])
  })

  it('puxa a imagem de dentro para a borda, no eixo da borda', () => {
    const [leftRed, leftGreen] = getPixel(map.data, width, 2, 40)
    const [rightRed, rightGreen] = getPixel(map.data, width, width - 3, 40)
    const [, topGreen] = getPixel(map.data, width, 60, 2)
    expect(leftRed).toBeGreaterThan(128)
    expect(leftGreen).toBe(128)
    expect(rightRed).toBeLessThan(128)
    expect(rightGreen).toBe(128)
    expect(topGreen).toBeGreaterThan(128)
    // Simetria: o lado direito espelha o esquerdo.
    expect(Math.abs(leftRed - 128 - (128 - rightRed))).toBeLessThanOrEqual(1)
  })
})

describe('brilho da borda', () => {
  const width = 120
  const height = 80
  const map = composeSpecularMap({ width, height, radius: 12 })

  it('acende a borda e deixa o miolo transparente', () => {
    expect(getPixel(map, width, 60, 40)[3]).toBe(0)
    expect(getPixel(map, width, 60, 1)[3]).toBeGreaterThan(0)
  })

  it('é mais forte no alto que embaixo, como luz vinda de cima', () => {
    expect(getPixel(map, width, 60, 1)[3]).toBeGreaterThan(getPixel(map, width, 60, height - 2)[3]!)
  })
})
