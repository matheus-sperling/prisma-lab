import { describe, expect, it } from 'vitest'
import {
  CAMERA_KEYFRAMES, PRISM_COLORS, STOP_COUNT, QUALITY_TIERS,
  getAtlasLayout, getBeamCandles, getFittedFov, getCameraPose, getInitialTier, getNextTier, getPrismColor, getRayLayout,
  getStopFromProgress, isInsidePrism,
} from '../app/utils/prism-scene/model'

const stopProgress = (stop: number) => stop / (STOP_COUNT - 1)

describe('modelo da cena do prisma', () => {
  it('liga cada trecho da rolagem a uma parada, inclusive as pontas', () => {
    expect(getStopFromProgress(0)).toBe(0)
    expect(getStopFromProgress(1)).toBe(STOP_COUNT - 1)
    expect(getStopFromProgress(stopProgress(3) + .01)).toBe(3)
    expect(getStopFromProgress(-2)).toBe(0)
    expect(getStopFromProgress(7)).toBe(STOP_COUNT - 1)
  })

  it('para a câmera exatamente em cada quadro-chave', () => {
    expect(CAMERA_KEYFRAMES).toHaveLength(STOP_COUNT)
    CAMERA_KEYFRAMES.forEach((keyframe, stop) => {
      const pose = getCameraPose(stopProgress(stop))
      pose.position.forEach((value, axis) => expect(value).toBeCloseTo(keyframe.position[axis]!))
      pose.target.forEach((value, axis) => expect(value).toBeCloseTo(keyframe.target[axis]!))
      expect(pose.fov).toBeCloseTo(keyframe.fov)
    })
  })

  it('anda sem saltos entre as paradas', () => {
    for (let p = 0; p < 1; p += .001) {
      const a = getCameraPose(p).position
      const b = getCameraPose(p + .001).position
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(.2)
    }
  })

  it('segura a câmera nas pontas quando a rolagem passa do limite', () => {
    expect(getCameraPose(-1)).toEqual(getCameraPose(0))
    expect(getCameraPose(2)).toEqual(getCameraPose(1))
    expect(getCameraPose(Number.NaN)).toEqual(getCameraPose(0))
  })

  it('atravessa o prisma: a parada das regras fica dentro do vidro', () => {
    expect(isInsidePrism(getCameraPose(stopProgress(2)).position)).toBe(true)
    expect(isInsidePrism(getCameraPose(0).position)).toBe(false)
  })

  it('abre um raio por moeda, em leque simétrico e em ordem', () => {
    const rays = getRayLayout(40, .6)
    expect(rays).toHaveLength(40)
    expect(rays[0]!.angle).toBeCloseTo(.3)
    expect(rays[39]!.angle).toBeCloseTo(-.3)
    for (let i = 1; i < rays.length; i++) expect(rays[i]!.angle).toBeLessThan(rays[i - 1]!.angle)
    for (const ray of rays) expect(Math.hypot(...ray.direction)).toBeCloseTo(1)
  })

  it('pinta o espectro com as cores do prisma da marca', () => {
    const toHex = (color: [number, number, number]) => `#${color.map(value => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`
    expect(toHex(getPrismColor(0))).toBe(PRISM_COLORS[0])
    expect(toHex(getPrismColor(1))).toBe(PRISM_COLORS[PRISM_COLORS.length - 1])
    expect(toHex(getPrismColor(-1))).toBe(PRISM_COLORS[0])
  })

  it('arruma os ícones das moedas numa textura só, sem sobrepor', () => {
    const atlas = getAtlasLayout(40)
    expect(atlas.cells).toHaveLength(40)
    expect(atlas.columns * atlas.rows).toBeGreaterThanOrEqual(40)
    const keys = new Set(atlas.cells.map(cell => `${cell.u},${cell.v}`))
    expect(keys.size).toBe(40)
    for (const cell of atlas.cells) {
      expect(cell.u).toBeGreaterThanOrEqual(0)
      expect(cell.v).toBeGreaterThanOrEqual(0)
      expect(cell.u + cell.size).toBeLessThanOrEqual(1 + 1e-9)
      expect(cell.v + cell.size).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('começa no celular sem a refração cara e nunca volta a subir de qualidade', () => {
    expect(getInitialTier({ isMobile: true, cpuCount: 8 })).not.toBe('high')
    expect(getInitialTier({ isMobile: false, cpuCount: 8 })).toBe('high')
    expect(QUALITY_TIERS.low.hasTransmission).toBe(false)
    expect(getNextTier('high', 40)).toBe('medium')
    expect(getNextTier('medium', 40)).toBe('low')
    expect(getNextTier('low', 40)).toBe('low')
    expect(getNextTier('medium', 8)).toBe('medium')
  })

  it('gera os candles do feixe sempre iguais para a mesma semente', () => {
    const candles = getBeamCandles(64, 7)
    expect(candles).toEqual(getBeamCandles(64, 7))
    expect(candles).not.toEqual(getBeamCandles(64, 8))
    for (const candle of candles) {
      expect(candle.offset).toBeGreaterThanOrEqual(0)
      expect(candle.offset).toBeLessThan(1)
      expect(candle.height).toBeGreaterThan(0)
    }
  })

  it('abre o campo de visão na tela em pé para o prisma não sair dos lados', () => {
    expect(getFittedFov(45, 16 / 9)).toBe(45)
    const portrait = getFittedFov(45, 9 / 19.5)
    expect(portrait).toBeGreaterThan(45)
    expect(portrait).toBeLessThanOrEqual(90)
  })
})
