import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  ASSEMBLE_TIMING,
  LOADER_ASSEMBLE_SECONDS,
  LOADER_TURN_SECONDS,
  LOADER_CENTER_DROP_RATIO,
  LOADER_DOT_COUNT,
  LOADER_MAX_FRAME_STEP_MS,
  LOADER_RADIUS_RATIO,
  SPINNER_DOT_RADIUS_CELLS,
  composeIntroTriangleHeightCss,
  composeSpinnerCluster,
  composeSpinnerKeyframes,
  getDotSize,
  getDotWeight,
  getIntroTriangleHeight,
  getNextAssembleElapsedMs,
  getSpinnerHead,
  getRingSpin,
  getRingSpinTotal,
  getSpinnerOpacityDuringAssemble,
} from '../app/utils/ascii-loader'
import { ASCII_PARTICLE_VERTEX } from '../app/utils/prism-scene/shaders'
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

  it('de um notebook para cima, todo ponto do círculo, com o disco maior, fica dentro da face', () => {
    const maxCellPx = Math.max(...Object.values(PRISM_CELL_PX))
    for (const [width, height] of [SCREENS.desktop, SCREENS.wide, [1280, 720]]) {
      const triangleHeight = getIntroTriangleHeight(width, height)
      const dotReach = triangleHeight * LOADER_RADIUS_RATIO + (SPINNER_DOT_RADIUS_CELLS.large + 0.5) * maxCellPx
      expect(dotReach).toBeLessThan(triangleHeight / 3)
    }
  })
})

describe('loading em ASCII da abertura: o círculo de pontos', () => {
  it('a cabeça dá uma volta por segundo e é o ponto mais forte, caindo pela cauda', () => {
    expect(getSpinnerHead(1)).toBeCloseTo(LOADER_DOT_COUNT)
    expect(getDotWeight(0)).toBe(1)
    for (let behind = 1; behind < LOADER_DOT_COUNT; behind++) expect(getDotWeight(behind)).toBeLessThan(getDotWeight(behind - 1))
    expect(getDotWeight(LOADER_DOT_COUNT)).toBe(1)
    expect(getDotWeight(-1)).toBe(getDotWeight(LOADER_DOT_COUNT - 1))
  })

  it('a cauda passa pelos três tamanhos, do maior ao menor', () => {
    const sizes = Array.from({ length: LOADER_DOT_COUNT }, (_, behind) => getDotSize(getDotWeight(behind)))
    expect(sizes[0]).toBe('large')
    expect(sizes).toContain('medium')
    expect(sizes.at(-1)).toBe('small')
  })

  it('cada ponto é um disco de glifos ASCII, com `+` só no miolo do maior', () => {
    const large = composeSpinnerCluster('large')
    expect(large.filter(glyph => glyph.glyph === '+')).toEqual([expect.objectContaining({ column: 0, row: 0 })])
    expect(composeSpinnerCluster('medium').every(glyph => glyph.glyph === '.')).toBe(true)
    expect(composeSpinnerCluster('small')).toHaveLength(1)
    for (const glyph of large) expect(Math.hypot(glyph.column, glyph.row)).toBeLessThanOrEqual(SPINNER_DOT_RADIUS_CELLS.large)
  })

  it('em cada degrau da volta só a camada do tamanho certo aparece', () => {
    const opacities = (size: 'large' | 'medium' | 'small') => [...composeSpinnerKeyframes(size).matchAll(/opacity: ([\d.]+)/g)].map(match => Number(match[1]))
    const large = opacities('large')
    const medium = opacities('medium')
    const small = opacities('small')
    expect(large[0]).toBe(1)
    for (let step = 0; step < LOADER_DOT_COUNT; step++) {
      expect([large[step], medium[step], small[step]].filter(value => value! > 0)).toHaveLength(1)
    }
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
    // A linha fica um tempo só girando antes de se deformar, para o loading ser reconhecido nela.
    expect(ASSEMBLE_TIMING.morphStart * LOADER_ASSEMBLE_SECONDS).toBeGreaterThanOrEqual(0.4)
    expect(ASSEMBLE_TIMING.morphLength * LOADER_ASSEMBLE_SECONDS).toBeGreaterThanOrEqual(1)
  })

  it('o shader usa os mesmos tempos e o centro do círculo inscrito', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float ASSEMBLE_FILL_START = ${ASSEMBLE_TIMING.fillStart}`)
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float ASSEMBLE_MORPH_LENGTH = ${ASSEMBLE_TIMING.morphLength}`)
    expect(ASCII_PARTICLE_VERTEX).toContain('uResolution * 0.5 - vec2(0.0, uAssemble.z)')
  })
})
