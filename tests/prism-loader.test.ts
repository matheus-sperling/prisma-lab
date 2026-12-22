import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_HOLDS,
  LOADER_JOIN,
  LOADER_JOIN_SECONDS,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  composeGlyphRoutes,
  composeIntroTriangleHeightCss,
  composeLoaderLayout,
  getGlyphProgress,
  getHoldCenter,
  getIntroTriangleHeight,
  getJoinDelay,
  getRevealProgress,
} from '../app/utils/prism-loader'
import { GLYPH_TONES, composePieceGlyphs, createChromeField, getPieceCells } from '../app/utils/loader-glyphs'
import { ASCII_PARTICLE_VERTEX } from '../app/utils/prism-scene/shaders'
import { INTRO_CAMERA_POSE, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, getFittedFov, projectIntroFaceCorners } from '../app/utils/prism-scene/model'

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

const SQRT3 = Math.sqrt(3)
const composeLayout = ([width, height]: readonly [number, number], pixelRatio = 1) => composeLoaderLayout({ width, height, pixelRatio, cell: 7 * pixelRatio })

describe('loading da abertura: os três prismas na espera', () => {
  it.each(Object.values(SCREENS))('cabem na tela de %i × %i sem encostar um no outro', (width, height) => {
    const layout = composeLayout([width, height])
    const pieceHeight = layout.unit * layout.hold.scale / 2
    const centers = LOADER_PIECES.map((_, index) => getHoldCenter(index, layout))
    for (const { x, y } of centers) {
      expect(Math.abs(x - width / 2) + pieceHeight / SQRT3).toBeLessThan(width / 2 - 12)
      expect(y - pieceHeight * 2 / 3).toBeGreaterThan(12)
      expect(y + pieceHeight / 3).toBeLessThan(height - 12)
    }
    const [top, left, right] = centers as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }]
    expect(right.x - left.x).toBeGreaterThan(pieceHeight * 2 / SQRT3)
    expect(left.y - pieceHeight * 2 / 3).toBeGreaterThan(top.y + pieceHeight / 3)
  })

  it('usam a célula do prisma grande, então têm o mesmo detalhe', () => {
    const layout = composeLayout(SCREENS.desktop)
    const rowCount = new Set(getPieceCells(layout.unit * LOADER_HOLDS.regular.scale / 2 / layout.cell).map(({ row }) => row)).size
    expect(rowCount).toBeGreaterThan(layout.unit / layout.cell * 0.65)
  })
})

describe('os símbolos dos três fluem até o prisma grande', () => {
  const layout = composeLayout(SCREENS.desktop)
  const routes = composeGlyphRoutes(layout)
  const lit = routes.filter(route => route.endAlpha === 1)

  it('cada casa do prisma grande recebe um símbolo, e um só', () => {
    const cells = new Set(lit.map(route => `${route.toX}|${route.toY}`))
    expect(cells.size).toBe(lit.length)
    // Área do triângulo em células, com folga para a borda.
    const area = layout.unit ** 2 / SQRT3 / layout.cell ** 2
    expect(Math.abs(cells.size - area) / area).toBeLessThan(0.06)
  })

  it('as casas são as da grade da cena, contada de baixo para cima no buffer', () => {
    for (const { toX, toY } of lit.slice(0, 400)) {
      expect((toX / layout.cell - 0.5) % 1).toBeCloseTo(0, 6)
      expect(((layout.height - toY) / layout.cell - 0.5) % 1).toBeCloseTo(0, 6)
    }
  })

  it('cada prisma pequeno forma cerca de um terço do grande, e todo símbolo dele tem para onde ir', () => {
    for (const piece of [0, 1, 2]) {
      expect(lit.filter(route => route.piece === piece).length / lit.length).toBeCloseTo(1 / 3, 1)
      const sources = new Set(routes.filter(route => route.piece === piece && route.startAlpha === 1).map(route => route.source))
      expect(sources.size).toBe(getPieceCells(layout.unit * layout.hold.scale / 2 / layout.cell).length)
    }
  })

  it('ninguém nasce nem some no meio da tela: só o que sobra se apaga ao pousar', () => {
    for (const route of routes) expect(route.startAlpha + route.endAlpha).toBeGreaterThan(0)
  })

  it('também fecha o prisma no celular em pé', () => {
    const phone = composeLayout(SCREENS.phone, 2)
    const phoneLit = composeGlyphRoutes(phone).filter(route => route.endAlpha === 1)
    const area = phone.unit ** 2 / SQRT3 / phone.cell ** 2
    expect(Math.abs(phoneLit.length - area) / area).toBeLessThan(0.1)
  })
})

describe('tempos da união', () => {
  it('cada símbolo parte e chega parado, sem salto de velocidade', () => {
    const step = 1e-3
    expect(getGlyphProgress(0, 0)).toBe(0)
    expect(getGlyphProgress(LOADER_JOIN.flight, 0)).toBe(1)
    let previousSpeed = 0
    for (let time = 0; time <= LOADER_JOIN.flight + 0.05; time += step) {
      const speed = (getGlyphProgress(time + step, 0) - getGlyphProgress(time, 0)) / step
      expect(speed).toBeGreaterThanOrEqual(0)
      expect(Math.abs(speed - previousSpeed)).toBeLessThan(0.12)
      previousSpeed = speed
    }
  })

  it('o meio fecha primeiro e as pontas por último', () => {
    expect(getJoinDelay(0, 0)).toBe(0)
    expect(getJoinDelay(0, -2 / 3)).toBeCloseTo(LOADER_JOIN.spread)
    expect(getJoinDelay(-1 / SQRT3, 1 / 3)).toBeCloseTo(LOADER_JOIN.spread)
  })

  it('o cromo da cena só acende numa casa depois de o símbolo pousar nela, e tudo termina no tempo', () => {
    for (const delay of [0, LOADER_JOIN.spread / 2, LOADER_JOIN.spread]) {
      const landing = delay + LOADER_JOIN.flight + LOADER_JOIN.jitter
      expect(getGlyphProgress(landing, delay + LOADER_JOIN.jitter)).toBe(1)
      expect(getRevealProgress(landing, delay)).toBeCloseTo(0)
      expect(getRevealProgress(LOADER_JOIN_SECONDS, delay)).toBeCloseTo(1)
    }
    expect(LOADER_JOIN_SECONDS).toBeLessThan(2)
  })

  it('o shader da cena usa os mesmos tempos', () => {
    for (const [name, value] of [['JOIN_SPREAD', LOADER_JOIN.spread], ['JOIN_FADE', LOADER_JOIN.fade], ['JOIN_LANDING', LOADER_JOIN.flight + LOADER_JOIN.jitter]] as const) {
      expect(ASCII_PARTICLE_VERTEX).toContain(`const float ${name} = ${value}`)
    }
  })
})

describe('cromo em ASCII das peças', () => {
  const countGlyphs = (path: string) => path.split('M').length - 1

  it('tem todos os tons do prisma grande, com a malha de pontos dominando', () => {
    const counts = composePieceGlyphs(56).map(countGlyphs)
    expect(counts).toHaveLength(GLYPH_TONES.length)
    for (const count of counts) expect(count).toBeGreaterThan(20)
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

  it('escorre sem salto: um instante depois quase tudo está igual', () => {
    const cells = getPieceCells(50)
    const now = createChromeField(1)
    const next = createChromeField(1 + 1 / 60)
    const later = createChromeField(1.6)
    const getChange = (field: typeof now) => Math.max(...cells.map(({ x, y }) => Math.abs(field(x, y) - now(x, y))))
    expect(getChange(next)).toBeLessThan(0.12)
    expect(getChange(later)).toBeGreaterThan(0.2)
  })
})
