import { describe, expect, it } from 'vitest'
import { MOOD, QUALITY, boxToFabric, bufferSize, cursorGlow, dragDirection, hasSpotlight, intensityFor, isInside, nextQuality, orbitLight, pressStrength, stepToward, tiltToward, toFabricSpace } from '../app/utils/candle-fabric/model'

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

  it('follows the drag direction smoothly, in shader space', () => {
    const right = dragDirection({ x: 1, y: 0 }, 10, 0)
    expect(right.x).toBeCloseTo(1)
    // Descer na tela é y negativo no shader.
    let dir = { x: 1, y: 0 }
    dir = dragDirection(dir, 0, 20)
    expect(dir.y).toBeLessThan(0)
    expect(dir.x).toBeGreaterThan(0)
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1)
    for (let i = 0; i < 40; i++) dir = dragDirection(dir, 0, 20)
    expect(dir.y).toBeCloseTo(-1)
    expect(dragDirection(dir, 0, 0)).toBe(dir)
    const reversed = dragDirection({ x: 1, y: 0 }, -10, 0, 1)
    expect(reversed.x).toBeCloseTo(-1)
  })

  it('lights the candles near the cursor while it is in the window', () => {
    let glow = 0
    for (let i = 0; i < 60; i++) glow = cursorGlow(glow, true, 1 / 60)
    expect(glow).toBeGreaterThan(0.95)
    expect(glow).toBeLessThanOrEqual(1)
    const lit = glow
    glow = cursorGlow(glow, false, 1 / 60)
    expect(glow).toBeLessThan(lit)
    for (let i = 0; i < 300; i++) glow = cursorGlow(glow, false, 1 / 60)
    expect(glow).toBeGreaterThanOrEqual(0)
    expect(glow).toBeLessThan(0.01)
  })
})
