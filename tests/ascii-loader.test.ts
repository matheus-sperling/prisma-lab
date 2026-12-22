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
  LOADER_RING_DASH_RATIO,
  LOADER_RING_STROKE_PX,
  composeIntroTriangleHeightCss,
  composeRingDashMask,
  composeRingStrandMask,
  composeRingSweepStops,
  getRingGlyphCount,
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

  it('a altura do triângulo em CSS (lvh e cqw, a largura do palco sem a barra de rolagem, como na cena) é a da projeção em qualquer tela', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const [apex, left] = projectIntroFaceCorners(width, height)
      expect(getIntroTriangleHeight(width, height)).toBeCloseTo(left.y - apex.y, 3)
    }
    expect(composeIntroTriangleHeightCss()).toMatch(/^max\([\d.]+lvh, min\([\d.]+lvh, [\d.]+cqw\)\)$/)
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

  it.each([64, 24])('a máscara de %i traços os tem iguais na volta, o primeiro centrado no topo', glyphCount => {
    const mask = composeRingDashMask(glyphCount)
    const start = Number(mask.match(/from (-[\d.]+)deg/)![1])
    const stops = [...mask.matchAll(/(#000|#0000) ([\d.]+)deg/g)].map(match => ({ isInk: match[1] === '#000', angle: Number(match[2]) }))
    const [off, on, inkEnd, gapStart, period] = stops
    expect(stops.map(stop => stop.isInk)).toEqual([false, true, true, false, false])
    expect(period!.angle * glyphCount).toBeCloseTo(360, 1)
    // Início e fim do traço, na metade de cada borda suave.
    const dashStart = (off!.angle + on!.angle) / 2
    const dashEnd = (inkEnd!.angle + gapStart!.angle) / 2
    expect((dashEnd - dashStart) / period!.angle).toBeCloseTo(LOADER_RING_DASH_RATIO, 3)
    expect(start + (dashStart + dashEnd) / 2).toBeCloseTo(0, 3)
  })

  it('a máscara tem dois fios, cada um centrado no próprio raio', () => {
    const offsets = [...composeRingStrandMask().matchAll(/calc\(var\(--radius\) ([+-]) ([\d.]+)px\)/g)].map(match => Number(`${match[1]}${match[2]}`))
    expect(offsets).toHaveLength(8)
    const centers = [offsets.slice(0, 4), offsets.slice(4)].map(edges => edges.reduce((sum, edge) => sum + edge, 0) / 4)
    expect(centers[0]).toBeCloseTo(-LOADER_CELL_PX)
    expect(centers[1]).toBeCloseTo(0)
    expect(offsets).toEqual([...offsets].sort((first, second) => first - second))
  })

  it('do celular ao monitor, os traços ficam perto de um por célula da volta: tracejado, nem colado nem ralo', () => {
    for (const [width, height] of [SCREENS.desktop, SCREENS.wide, SCREENS.tablet, SCREENS.phone, [1280, 720], [320, 568], [844, 390]] as const) {
      const spacing = 2 * Math.PI * getIntroTriangleHeight(width, height) * LOADER_RADIUS_RATIO / getRingGlyphCount(width, height)
      expect(spacing / LOADER_CELL_PX).toBeGreaterThan(0.55)
      expect(spacing / LOADER_CELL_PX).toBeLessThan(1.5)
    }
  })

  it('o shader desenha os mesmos traços, em arco, com as medidas do anel em CSS', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('uniform float uRingGlyphCount;')
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float RING_DASH_RATIO = ${LOADER_RING_DASH_RATIO}`)
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float RING_STROKE_RATIO = ${LOADER_RING_STROKE_PX / LOADER_CELL_PX}`)
    expect(ASCII_PARTICLE_VERTEX).toContain('uniform float uRingCell;')
    expect(ASCII_PARTICLE_FRAGMENT).toContain('arcDistance(')
    // Um glifo só por casa: sem casa vazia nem traço dobrado.
    expect(ASCII_PARTICLE_VERTEX).toContain('slotShare')
  })

  it('a cauda acende até a cabeça, que fica no topo, e segue a opacidade do anel', () => {
    const stops = composeRingSweepStops()
    expect(stops[0]!.turn).toBe(0)
    expect(stops.at(-1)).toEqual({ turn: 1, opacity: 1 })
    for (const { turn, opacity } of stops.slice(1)) expect(opacity).toBeCloseTo(getRingOpacity(getRingWeight(1 - turn)), 3)
    for (let index = 1; index < stops.length; index++) expect(stops[index]!.opacity).toBeGreaterThanOrEqual(stops[index - 1]!.opacity)
    expect(stops[0]!.opacity).toBeLessThan(0.1)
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
