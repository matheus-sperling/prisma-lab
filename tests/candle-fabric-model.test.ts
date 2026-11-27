import { describe, expect, it } from 'vitest'
import { MOOD, QUALITY, bufferSize, intensityFor, nextQuality, orbitLight, pressStrength, stepToward, toFabricSpace } from '../app/utils/candle-fabric/model'

describe('candle fabric model', () => {
  it('keeps the app background calmer than the access screens', () => {
    expect(intensityFor('access')).toBe(MOOD.access)
    expect(intensityFor('app')).toBeLessThan(intensityFor('access'))
  })

  it('approaches the target without overshooting', () => {
    let value = 0
    for (let i = 0; i < 200; i++) {
      value = stepToward(value, 1, 1 / 60, 0.45)
      expect(value).toBeLessThanOrEqual(1)
    }
    expect(value).toBeGreaterThan(0.99)
    expect(stepToward(0.3, 1, 0, 0.45)).toBe(0.3)
    expect(stepToward(0.3, 1, 0.1, 0)).toBe(1)
  })

  it('only steps quality down and stops at the last level', () => {
    expect(nextQuality(0, 16)).toBe(0)
    expect(nextQuality(0, 30)).toBe(1)
    expect(nextQuality(QUALITY.length - 1, 80)).toBe(QUALITY.length - 1)
  })

  it('caps the drawing buffer at the pixel budget', () => {
    const size = bufferSize(3840, 2160, 2, 1, 2.4e6)
    expect(size.width * size.height).toBeLessThanOrEqual(2.4e6 * 1.01)
    expect(size.width / size.height).toBeCloseTo(3840 / 2160, 2)
    expect(bufferSize(800, 600, 1, 1)).toEqual({ width: 800, height: 600 })
  })

  it('maps the viewport centre to the shader origin with y pointing up', () => {
    expect(toFabricSpace(500, 400, 1000, 800)).toEqual({ x: 0, y: 0 })
    expect(toFabricSpace(500, 0, 1000, 800).y).toBeCloseTo(0.5)
  })

  it('keeps the idle light orbit inside the viewport', () => {
    for (let t = 0; t < 600; t += 3.7) {
      const { x, y } = orbitLight(t)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(1)
    }
  })

  it('presses harder with speed and relaxes when the cursor stops', () => {
    const pressed = pressStrength(0, 2000, 0.1)
    expect(pressed).toBeGreaterThan(0.5)
    expect(pressed).toBeLessThanOrEqual(1)
    expect(pressStrength(pressed, 0, 0.1)).toBeLessThan(pressed)
  })
})
