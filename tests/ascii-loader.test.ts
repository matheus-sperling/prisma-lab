import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  ASSEMBLE_TIMING,
  LOADER_ASSEMBLE_SECONDS,
  LOADER_TURN_SECONDS,
  LOADER_CENTER_DROP_RATIO,
  LOADER_MAX_FRAME_STEP_MS,
  LOADER_RADIUS_RATIO,
  LOADER_CELL_PX,
  LOADER_RING_GLYPH_COUNT,
  composeIntroTriangleHeightCss,
  composeRingGlyphs,
  composeRingKeyframes,
  getRingOpacity,
  getRingWeight,
  getIntroTriangleHeight,
  getNextAssembleElapsedMs,
  getSpinnerHead,
  getRingSpin,
  getRingSpinTotal,
  getSpinnerOpacityDuringAssemble,
} from '../app/utils/ascii-loader'
import { ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX } from '../app/utils/prism-scene/shaders'
import { INTRO_CAMERA_POSE, PRISM_CELL_PX, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, getFittedFov, projectIntroFaceCorners } from '../app/utils/prism-scene/model'

const SCREENS = { desktop: [1440, 900], wide: [2560, 1080], tablet: [820, 1180], phone: [390, 844] } as const

function projectWithThree(width: number, height: number) {
  const aspect = width / height
  const camera = new PerspectiveCamera(getFittedFov(INTRO_CAMERA_POSE.fov, aspect), aspect, 0.1, 100)
  camera.position.set(...INTRO_CAMERA_POSE.position)
  camera.lookAt(new Vector3(...INTRO_CAMERA_POSE.target))
  camera.updateMatrixWorld()
  const face: [number, number][] = [[0, PRISM_HEIGHT * 2 / 3], [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3], [PRISM_SIDE / 2, -PRISM_HEIGHT / 3]]
  return face.map(([x, y]) => {
    const point = new Vector3(x, y, PRISM_DEPTH / 2).project(camera)
    return { x: (point.x * 0.5 + 0.5) * width, y: (0.5 - point.y * 0.5) * height }
  })
}

describe('loading em ASCII da abertura: onde o prisma vai acender', () => {
  it('a projeção sem three.js bate com a do three.js, em pé e deitada', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const corners = projectIntroFaceCorners(width, height)
      projectWithThree(width, height).forEach((point, index) => {
        expect(corners[index]!.x).toBeCloseTo(point.x, 3)
        expect(corners[index]!.y).toBeCloseTo(point.y, 3)
      })
    }
  })

  it('a altura do triângulo em CSS (lvh e vw) é a da projeção em qualquer tela', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const [apex, left] = projectIntroFaceCorners(width, height)
      expect(getIntroTriangleHeight(width, height)).toBeCloseTo(left.y - apex.y, 3)
    }
    expect(composeIntroTriangleHeightCss()).toMatch(/^max\([\d.]+lvh, min\([\d.]+lvh, [\d.]+vw\)\)$/)
  })

  it('o centro do círculo é o centro do triângulo: 1/6 da altura abaixo do meio da tela', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const [apex, left, right] = projectIntroFaceCorners(width, height)
      const triangleHeight = left.y - apex.y
      expect((apex.y + left.y) / 2).toBeCloseTo(height / 2, 3)
      expect((left.x + right.x) / 2).toBeCloseTo(width / 2, 3)
      expect((apex.y + left.y + right.y) / 3).toBeCloseTo(height / 2 + triangleHeight * LOADER_CENTER_DROP_RATIO, 3)
    }
  })

  it('de um notebook para cima, o anel inteiro (com meia célula de traço) fica dentro da face', () => {
    const maxCellPx = Math.max(...Object.values(PRISM_CELL_PX))
    for (const [width, height] of [SCREENS.desktop, SCREENS.wide, [1280, 720]]) {
      const triangleHeight = getIntroTriangleHeight(width, height)
      expect(triangleHeight * LOADER_RADIUS_RATIO + maxCellPx / 2).toBeLessThan(triangleHeight / 3)
    }
  })
})

describe('loading em ASCII da abertura: o anel de traços', () => {
  it('a cabeça dá uma volta por segundo e é o traço mais forte, apagando pela cauda', () => {
    expect(getSpinnerHead(1)).toBeCloseTo(1)
    expect(getRingWeight(0)).toBe(1)
    for (let step = 1; step < 20; step++) expect(getRingWeight(step / 20)).toBeLessThan(getRingWeight((step - 1) / 20))
    expect(getRingWeight(1)).toBe(1)
    expect(getRingOpacity(1)).toBeCloseTo(1)
    expect(getRingOpacity(0)).toBeCloseTo(0.0625)
  })

  it('os traços cobrem a volta por igual em dois fios, cada um na tangente exata', () => {
    const glyphs = composeRingGlyphs()
    expect(glyphs).toHaveLength(LOADER_RING_GLYPH_COUNT * 2)
    expect(glyphs[0]).toMatchObject({ turn: 0, x: 0, y: -1, strokeAngle: 0, inset: 0 })
    expect(glyphs[LOADER_RING_GLYPH_COUNT / 4]).toMatchObject({ turn: 0.25, strokeAngle: 90 })
    expect(glyphs[LOADER_RING_GLYPH_COUNT / 4]!.x).toBeCloseTo(1)
    expect(glyphs[3]!.strokeAngle).toBeCloseTo(3 / LOADER_RING_GLYPH_COUNT * 360)
    expect(glyphs[LOADER_RING_GLYPH_COUNT]).toMatchObject({ turn: 0, inset: 1 })
  })

  it('num notebook os traços ficam perto de um por célula da volta: tracejado, nem colado nem ralo', () => {
    for (const [width, height] of [SCREENS.desktop, [1280, 720]]) {
      const spacing = 2 * Math.PI * getIntroTriangleHeight(width, height) * LOADER_RADIUS_RATIO / LOADER_RING_GLYPH_COUNT
      expect(spacing / LOADER_CELL_PX).toBeGreaterThan(0.75)
      expect(spacing / LOADER_CELL_PX).toBeLessThan(1.5)
    }
  })

  it('o shader põe o anel nas mesmas casas, com o traço na tangente exata', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float RING_GLYPH_COUNT = ${LOADER_RING_GLYPH_COUNT.toFixed(1)}`)
    expect(ASCII_PARTICLE_FRAGMENT).toContain('if (vRingStroke > 0.5)')
  })

  it('os quadros-chave começam na cabeça acesa e apagam até a ponta da cauda', () => {
    const opacities = [...composeRingKeyframes().matchAll(/opacity: ([\d.]+)/g)].map(match => Number(match[1]))
    expect(opacities[0]).toBe(1)
    for (let index = 1; index < opacities.length; index++) expect(opacities[index]).toBeLessThanOrEqual(opacities[index - 1]!)
    expect(opacities.at(-1)).toBeLessThan(0.1)
  })

  it('o shader desenha a linha com a mesma cauda do anel em CSS', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('pow(1.0 - behind, 1.6)')
    expect(ASCII_PARTICLE_VERTEX).toContain('0.3 + 0.9 * weight')
    expect(ASCII_PARTICLE_VERTEX).toContain('mix(0.25, 1.0, weight)')
  })

  it('o shader do prisma desloca os glifos do loading', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('uniform vec4 uAssemble;')
    expect(ASCII_PARTICLE_VERTEX).toContain('+ assembleOffset')
  })
})

describe('relógio do voo dos glifos', () => {
  it('um quadro atrasado pelo 3D avança só um passo curto, e o voo não é pulado', () => {
    expect(getNextAssembleElapsedMs(0, 877)).toBe(LOADER_MAX_FRAME_STEP_MS)
    expect(getNextAssembleElapsedMs(100, 16)).toBe(116)
  })

  it('mesmo com o navegador travado o voo leva vários quadros', () => {
    let elapsed = 0
    let frameCount = 0
    while (elapsed < 1100) {
      elapsed = getNextAssembleElapsedMs(elapsed, 600)
      frameCount++
    }
    expect(frameCount).toBeGreaterThanOrEqual(20)
  })
})

describe('tempos da transformação em prisma', () => {
  it('a linha acende enquanto os pontos apagam, vira o contorno e só depois o miolo acende', () => {
    expect(getSpinnerOpacityDuringAssemble(0)).toBe(1)
    expect(getSpinnerOpacityDuringAssemble(ASSEMBLE_TIMING.ringIn / 2)).toBeCloseTo(0.5)
    expect(getSpinnerOpacityDuringAssemble(ASSEMBLE_TIMING.ringIn)).toBe(0)
    expect(ASSEMBLE_TIMING.ringIn).toBeLessThanOrEqual(ASSEMBLE_TIMING.morphStart)
    expect(ASSEMBLE_TIMING.morphStart + ASSEMBLE_TIMING.morphLength).toBeLessThanOrEqual(ASSEMBLE_TIMING.fillStart)
    expect(ASSEMBLE_TIMING.fillStart + ASSEMBLE_TIMING.fillSpread + ASSEMBLE_TIMING.fillFade).toBeLessThanOrEqual(1)
  })

  it('a linha começa girando na velocidade do loading e freia até parar no fim da deformação', () => {
    const spinEnd = ASSEMBLE_TIMING.morphStart + ASSEMBLE_TIMING.morphLength
    const step = 0.0001
    const startSpeed = getRingSpin(step) / (step * LOADER_ASSEMBLE_SECONDS)
    expect(startSpeed).toBeCloseTo(2 * Math.PI / LOADER_TURN_SECONDS, 1)
    expect(getRingSpin(spinEnd)).toBeCloseTo(getRingSpinTotal())
    expect(getRingSpin(spinEnd) - getRingSpin(spinEnd - step)).toBeLessThan(1e-4)
    expect(getRingSpin(1)).toBe(getRingSpin(spinEnd))
    expect(ASSEMBLE_TIMING.morphLength * LOADER_ASSEMBLE_SECONDS).toBeGreaterThanOrEqual(1)
  })

  it('o shader usa os mesmos tempos e o centro do círculo inscrito', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float ASSEMBLE_FILL_START = ${ASSEMBLE_TIMING.fillStart}`)
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float ASSEMBLE_MORPH_LENGTH = ${ASSEMBLE_TIMING.morphLength}`)
    expect(ASCII_PARTICLE_VERTEX).toContain('uResolution * 0.5 - vec2(0.0, uAssemble.z)')
  })
})
