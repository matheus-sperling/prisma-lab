import { describe, expect, it } from 'vitest'
import { MOOD, QUALITY, REVEALED, SURGE_SECONDS, boxToFabric, bufferSize, hasSpotlight, intensityFor, isInside, nextQuality, orbitLight, cursorGlow, revealUniform, stepToward, surgeLevel, tiltToward, toFabricSpace } from '../app/utils/candle-fabric/model'

describe('candle fabric model', () => {
  it('keeps the access screen black until the first ripple reveals it', () => {
    expect(revealUniform(true, null, -Infinity, 9)).toEqual([-1, 0])
    expect(revealUniform(true, 8, 8, 9)).toEqual([1, 1])
    expect(revealUniform(true, 8, 12, 13)).toEqual([5, 0])
    expect(revealUniform(false, null, -Infinity, 9)).toEqual([REVEALED, 0])
  })

  it('fires the surge fast and lets it fade out within its lifetime', () => {
    expect(surgeLevel(0)).toBe(0)
    expect(surgeLevel(-1)).toBe(0)
    expect(surgeLevel(0.08)).toBeGreaterThan(0.8)
    expect(surgeLevel(0.6)).toBeLessThan(surgeLevel(0.2))
    expect(surgeLevel(SURGE_SECONDS)).toBe(0)
    expect(surgeLevel(Number.NaN)).toBe(0)
  })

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

  it('places a centred card at the shader origin, sized by the viewport height', () => {
    const card = boxToFabric({ left: 400, top: 300, width: 200, height: 200 }, 1000, 800)
    expect(card).toEqual({ x: 0, y: 0, halfWidth: 0.125, halfHeight: 0.125 })
  })

  it('detects the cursor over the card and tilts toward it within bounds', () => {
    const box = { left: 100, top: 100, width: 200, height: 100 }
    expect(isInside(box, 150, 150)).toBe(true)
    expect(isInside(box, 99, 150)).toBe(false)
    expect(tiltToward(box, 200, 150)).toEqual({ x: 0, y: 0 })
    expect(tiltToward(box, 300, 100)).toEqual({ x: 1, y: -1 })
    expect(tiltToward(box, 900, 900)).toEqual({ x: 1, y: 1 })
  })
})

describe('spotlight', () => {
  it('only follows the mouse on the access screen', () => {
    expect(hasSpotlight('access')).toBe(true)
    expect(hasSpotlight('app')).toBe(false)
  })

  it('shows the chart crosshair while the mouse is in the window', () => {
    let glow = 0
    for (let i = 0; i < 60; i++) glow = cursorGlow(glow, true, 1 / 60)
    expect(glow).toBeGreaterThan(0.95)
    expect(glow).toBeLessThanOrEqual(1)
    const shown = glow
    glow = cursorGlow(glow, false, 1 / 60)
    expect(glow).toBeLessThan(shown)
    for (let i = 0; i < 300; i++) glow = cursorGlow(glow, false, 1 / 60)
    expect(glow).toBeGreaterThanOrEqual(0)
    expect(glow).toBeLessThan(0.01)
  })
})
