import { describe, expect, it } from 'vitest'
import { surfaceProximity, tiltPoint } from '../app/composables/useSurfaceLight'

describe('surface light', () => {
  const rect = { left: 100, top: 100, right: 300, bottom: 200 }

  it('is fully lit while the cursor is over the panel', () => {
    expect(surfaceProximity(rect, 150, 150)).toBe(1)
    expect(surfaceProximity(rect, 300, 200)).toBe(1)
  })

  it('fades with the distance to the nearest edge and goes dark past the reach', () => {
    expect(surfaceProximity(rect, 380, 150, 160)).toBeCloseTo(0.5)
    expect(surfaceProximity(rect, 300 + 120, 200 + 160, 160)).toBe(0)
    expect(surfaceProximity(rect, 0, 0, 160)).toBeGreaterThan(0)
  })
})

describe('tilt point', () => {
  const rect = { left: 100, top: 100, right: 300, bottom: 200 }

  it('normalizes the cursor position inside the element', () => {
    expect(tiltPoint(rect, 200, 150)).toEqual({ x: 0.5, y: 0.5 })
    expect(tiltPoint(rect, 100, 100)).toEqual({ x: 0, y: 0 })
    expect(tiltPoint(rect, 300, 200)).toEqual({ x: 1, y: 1 })
  })

  it('is null outside the element or for an empty box', () => {
    expect(tiltPoint(rect, 99, 150)).toBeNull()
    expect(tiltPoint(rect, 200, 201)).toBeNull()
    expect(tiltPoint({ left: 0, top: 0, right: 0, bottom: 10 }, 0, 5)).toBeNull()
  })
})
