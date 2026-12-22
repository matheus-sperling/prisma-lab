import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_FILL_TIMING,
  LOADER_FLIGHT_MS,
  LOADER_HOLDS,
  LOADER_MAX_FRAME_STEP_MS,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  LOADER_STAGGER_MS,
  composeIntroTriangleHeightCss,
  composePieceFrames,
  createWarmup,
  getIntroTriangleHeight,
  getLoaderOpacity,
  getNextAssembleElapsedMs,
  getPiecePose,
  type LoaderHold,
  type PiecePose,
} from '../app/utils/prism-loader'
import { GLYPH_FRAME_COUNT, GLYPH_TONES, composePieceGlyphs, getGlyphRowCount } from '../app/utils/loader-glyphs'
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

describe('loading da abertura: onde o prisma vai acender', () => {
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

  it('o centro das peças é o centro do triângulo: 1/6 da altura abaixo do meio da tela', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const [apex, left, right] = projectIntroFaceCorners(width, height)
      const triangleHeight = left.y - apex.y
      expect((apex.y + left.y) / 2).toBeCloseTo(height / 2, 3)
      expect((left.x + right.x) / 2).toBeCloseTo(width / 2, 3)
      expect((apex.y + left.y + right.y) / 3).toBeCloseTo(height / 2 + triangleHeight * LOADER_CENTER_DROP_RATIO, 3)
    }
  })
})

type Point = [number, number]
const SQRT3 = Math.sqrt(3)
/** Vértices de uma peça (metade do prisma grande), em alturas do triângulo grande, com o y para baixo. */
function getPieceCorners({ x, y, turn, scale }: PiecePose, hold: LoaderHold = LOADER_HOLDS.regular): Point[] {
  const size = scale * hold.scale
  return ([[0, -1 / 3], [1 / (2 * SQRT3), 1 / 6], [-1 / (2 * SQRT3), 1 / 6]] as Point[]).map(([unitX, unitY]) => {
    const [cornerX, cornerY] = [unitX * size, unitY * size]
    const angle = turn * 2 * Math.PI
    return [x + cornerX * Math.cos(angle) - cornerY * Math.sin(angle), y + cornerX * Math.sin(angle) + cornerY * Math.cos(angle)]
  })
}
const hasCorner = (corners: Point[], [x, y]: Point) => corners.some(corner => Math.hypot(corner[0] - x, corner[1] - y) < 1e-6)

describe('loading da abertura: as três peças', () => {
  const settled = LOADER_PIECES.map((_, index) => getPieceCorners(getPiecePose(index, 1)))

  it('encaixadas, cada uma ocupa uma ponta do prisma grande e encosta nas outras duas', () => {
    const outer: Point[] = [[0, -2 / 3], [-1 / SQRT3, 1 / 3], [1 / SQRT3, 1 / 3]]
    const middles: Point[] = [[-1 / (2 * SQRT3), -1 / 6], [1 / (2 * SQRT3), -1 / 6], [0, 1 / 3]]
    settled.forEach((corners, index) => {
      expect(hasCorner(corners, outer[index]!)).toBe(true)
      // Os outros dois vértices são meios de lado: só sobra o vão do meio, de cabeça para baixo.
      expect(middles.filter(middle => hasCorner(corners, middle))).toHaveLength(2)
    })
  })

  it('carregando, ficam afastadas do centro e em pé; na saída recuam antes de avançar', () => {
    LOADER_PIECES.forEach((_, index) => {
      const getReach = (progress: number) => { const pose = getPiecePose(index, progress); return Math.hypot(pose.x, pose.y) }
      expect(getReach(0)).toBeGreaterThan(getReach(1) * 1.3)
      expect(getReach(0.15)).toBeGreaterThan(getReach(0))
      // Um terço de volta deixa o triângulo igual: parte e chega em pé.
      expect((getPiecePose(index, 1).turn - getPiecePose(index, 0).turn) * 3).toBeCloseTo(1)
    })
  })

  it('param de girar antes de encostar, para uma ponta não atravessar a outra peça', () => {
    const late = getPiecePose(0, 0.9)
    expect(late.turn).toBeCloseTo(getPiecePose(0, 1).turn, 1)
    expect(Math.hypot(late.x, late.y)).toBeGreaterThan(1 / 3)
  })

  it('os quadros do voo começam parados e terminam no encaixe', () => {
    const frames = composePieceFrames(1, LOADER_HOLDS.regular)
    expect(frames.length).toBeGreaterThan(12)
    expect(frames[0]).toEqual(composePieceFrames(1, LOADER_HOLDS.regular)[0])
    expect(frames.at(-1)!.transform).toBe('translate(-0.28868em, 0.16667em) rotate(0.33333turn) scale(0.68966)')
  })

  it('o encaixe inteiro cabe em menos de um segundo', () => {
    expect(LOADER_FLIGHT_MS + LOADER_STAGGER_MS * 2).toBeLessThan(1000)
  })

  it.each(Object.entries(LOADER_HOLDS))('%s: nenhuma peça atravessa a outra durante o voo', (_, hold) => {
    // Separadas se algum lado de uma delas deixa a outra inteira do lado de fora.
    const isApart = (first: Point[], second: Point[]) => [[first, second], [second, first]].some(([base, other]) => base!.some((corner, index) => {
      const next = base![(index + 1) % 3]!
      return other!.every(([x, y]) => (next[0] - corner[0]) * (y - corner[1]) - (next[1] - corner[1]) * (x - corner[0]) < 2e-3)
    }))
    for (let time = 0; time <= LOADER_FLIGHT_MS + LOADER_STAGGER_MS * 2; time += 10) {
      const corners = LOADER_PIECES.map((_piece, index) => getPieceCorners(getPiecePose(index, Math.min(1, Math.max(0, (time - index * LOADER_STAGGER_MS) / LOADER_FLIGHT_MS)), hold), hold))
      for (const [first, second] of [[0, 1], [1, 2], [0, 2]] as const) expect(isApart(corners[first]!, corners[second]!), `${time} ms`).toBe(true)
    }
  })

  it.each(Object.values(SCREENS))('na espera, as três cabem na tela de %i × %i', (width, height) => {
    const hold = width <= 640 && height > width ? LOADER_HOLDS.portrait : LOADER_HOLDS.regular
    const unit = getIntroTriangleHeight(width, height) * LOADER_SILHOUETTE_SCALE
    const center = height / 2 + getIntroTriangleHeight(width, height) * LOADER_CENTER_DROP_RATIO
    const corners = LOADER_PIECES.flatMap((_, index) => getPieceCorners(getPiecePose(index, 0, hold), hold))
    for (const [x, y] of corners) {
      expect(Math.abs(x * unit)).toBeLessThan(width / 2 - 12)
      expect(Math.abs(center + y * unit - height / 2)).toBeLessThan(height / 2 - 12)
    }
  })
})

describe('cromo em ASCII das peças', () => {
  const countGlyphs = (path: string) => path.split('M').length - 1

  it('cada peça tem tanto glifo quanto o prisma grande, com todos os tons dele', () => {
    const pieceHeight = getIntroTriangleHeight(...SCREENS.desktop) * LOADER_SILHOUETTE_SCALE * LOADER_HOLDS.regular.scale / 2
    const bigPrismRowCount = getIntroTriangleHeight(...SCREENS.desktop) * LOADER_SILHOUETTE_SCALE / PRISM_CELL_PX.high
    expect(getGlyphRowCount(pieceHeight)).toBeGreaterThan(bigPrismRowCount * 0.8)
    const counts = composePieceGlyphs(56).map(countGlyphs)
    expect(counts).toHaveLength(GLYPH_TONES.length)
    for (const count of counts) expect(count).toBeGreaterThan(20)
    // A malha de pontos domina, como nas sombras do cromo.
    expect(counts[0]! + counts[1]!).toBeGreaterThan(counts[2]! + counts[3]! + counts[4]!)
  })

  it('fica dentro da peça e é o mesmo no servidor e no navegador', () => {
    const paths = composePieceGlyphs(40)
    expect(paths).toEqual(composePieceGlyphs(40))
    for (const path of paths) {
      for (const [, x, y] of path.matchAll(/M([\d.-]+) ([\d.-]+)/g)) {
        expect(Number(y)).toBeGreaterThan(-66.7)
        expect(Number(y)).toBeLessThan(33.4)
        expect(Math.abs(Number(x))).toBeLessThan((Number(y) + 66.7) / SQRT3 + 1)
      }
    }
  })

  it('escorre: cada quadro muda, e a volta emenda sem salto', () => {
    const frames = Array.from({ length: GLYPH_FRAME_COUNT }, (_, frame) => composePieceGlyphs(30, frame).join())
    expect(new Set(frames).size).toBe(GLYPH_FRAME_COUNT)
    expect(composePieceGlyphs(30, GLYPH_FRAME_COUNT)).toEqual(composePieceGlyphs(30, 0))
  })
})

describe('aquecimento da cena', () => {
  /** Alimenta os intervalos entre quadros e devolve em qual deles a cena foi dada como pronta. */
  function getReadyFrame(intervals: number[]) {
    const isWarm = createWarmup()
    let now = 1000
    if (isWarm(now)) return 0
    return intervals.findIndex(interval => isWarm(now += interval)) + 1
  }

  it('espera um trecho sem atraso, e não só um quadro bom', () => {
    expect(getReadyFrame(Array(40).fill(16))).toBeGreaterThanOrEqual(7)
    // A 240 Hz, quatro quadros passam em 16 ms e caberiam entre dois shaders.
    expect(getReadyFrame(Array(100).fill(4))).toBeGreaterThanOrEqual(28)
  })

  it('um quadro travado recomeça a contagem', () => {
    const calm = Array(5).fill(16)
    expect(getReadyFrame([...calm, 600, ...Array(40).fill(16)])).toBeGreaterThan(12)
  })

  it('num aparelho sempre lento, não segura a abertura para sempre', () => {
    expect(getReadyFrame(Array(100).fill(80))).toBeGreaterThan(0)
  })
})

describe('relógio do cromo que se espalha', () => {
  it('um quadro atrasado pelo 3D avança só um passo curto, e a onda não é pulada', () => {
    expect(getNextAssembleElapsedMs(0, 877)).toBe(LOADER_MAX_FRAME_STEP_MS)
    expect(getNextAssembleElapsedMs(100, 16)).toBe(116)
  })

  it('mesmo com o navegador travado a onda leva vários quadros', () => {
    let elapsed = 0
    let frameCount = 0
    while (elapsed < 1100) {
      elapsed = getNextAssembleElapsedMs(elapsed, 600)
      frameCount++
    }
    expect(frameCount).toBeGreaterThanOrEqual(20)
  })
})

describe('cromo que se espalha do vão até as pontas', () => {
  it('termina de acender dentro do tempo, e as peças só somem com ele já por baixo', () => {
    expect(LOADER_FILL_TIMING.spread + LOADER_FILL_TIMING.fade).toBeLessThanOrEqual(1)
    expect(getLoaderOpacity(0)).toBe(1)
    expect(getLoaderOpacity(0.25)).toBeGreaterThan(0.9)
    expect(getLoaderOpacity(1)).toBe(0)
  })

  it('o shader usa os mesmos tempos, sem nada do antigo anel', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('uniform vec3 uAssemble;')
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float FILL_SPREAD = ${LOADER_FILL_TIMING.spread}`)
    expect(ASCII_PARTICLE_VERTEX).toContain(`const float FILL_FADE = ${LOADER_FILL_TIMING.fade}`)
    expect(ASCII_PARTICLE_VERTEX).not.toMatch(/ring stroke|uRing|getBorderRadius|slotShare/i)
  })
})
