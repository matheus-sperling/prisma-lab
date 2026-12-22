import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  CHROME_FRAME_COUNT,
  LOADER_CENTER_DROP_RATIO,
  LOADER_CROSSFADE,
  LOADER_HOLDS,
  LOADER_JOIN,
  LOADER_JOIN_SECONDS,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  composeGlyphRoutes,
  composeIntroTriangleHeightCss,
  composeLoaderLayout,
  createChromeSampler,
  getChromeGrid,
  getGlyphProgress,
  getHoldCenter,
  getIntroTriangleHeight,
  getJoinDelay,
  getRevealProgress,
  getSymbolFade,
} from '../app/utils/prism-loader'
import { FIRST_FRAME_ROWS, GLYPH_TONES, composePieceGlyphs, createChromeField, getCellFloor, getGlyphEnergy, getGlyphStage, getLoaderLight, getPieceCells } from '../app/utils/loader-glyphs'
import { ASCII_PARTICLE_VERTEX } from '../app/utils/prism-scene/shaders'
import { INTRO_CAMERA_POSE, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, PRISM_CELL_PX, composeCellScript, getFittedFov, getInitialTier, projectIntroFaceCorners } from '../app/utils/prism-scene/model'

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

describe('o cromo da cena dentro do loading', () => {
  it('o recorte da grade cobre toda casa do prisma e as vizinhas dela, em qualquer tela', () => {
    for (const screen of Object.values(SCREENS)) {
      const layout = composeLayout(screen)
      const { column, row, columns, rows } = getChromeGrid(layout)
      for (const { toX, toY } of composeGlyphRoutes(layout)) {
        const cellX = Math.floor(toX / layout.cell) - column
        const cellY = Math.floor((layout.height - toY) / layout.cell) - row
        expect(cellX > 0 && cellX < columns - 1 && cellY > 0 && cellY < rows - 1).toBe(true)
      }
    }
  })

  it('cada casa lê o próprio brilho, e o tempo passa de um instante a outro sem salto', () => {
    const grid = { column: 3, row: 2, columns: 4, rows: 5 }
    const size = grid.columns * grid.rows
    const levels = Uint8Array.from({ length: size * CHROME_FRAME_COUNT }, (_, index) => index % size * 5 + Math.floor(index / size) * 10)
    const chrome = { width: 100, height: 90, cell: 10, ...grid, levels }
    // Coluna 5 e linha 3 da grade, contada de baixo para cima.
    const x = 55
    const y = 90 - 35
    expect(createChromeSampler(chrome, 0)(x, y) * 255).toBeCloseTo((1 * 4 + 2) * 5)
    expect(createChromeSampler(chrome, LOADER_JOIN_SECONDS)(x, y) * 255).toBeCloseTo(30 + 10 * (CHROME_FRAME_COUNT - 1))
    expect(createChromeSampler(chrome, LOADER_JOIN_SECONDS / 2)(x, y) * 255).toBeCloseTo(30 + 5 * (CHROME_FRAME_COUNT - 1))
    expect(createChromeSampler(chrome, 0)(5, 5)).toBe(0)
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
    expect(LOADER_JOIN_SECONDS).toBeLessThanOrEqual(2)
  })

  it('o shader da cena usa os mesmos tempos', () => {
    for (const [name, value] of [['JOIN_SPREAD', LOADER_JOIN.spread], ['JOIN_FADE', LOADER_JOIN.fade], ['JOIN_LANDING', LOADER_JOIN.flight + LOADER_JOIN.jitter]] as const) {
      expect(ASCII_PARTICLE_VERTEX).toContain(`const float ${name} = ${value}`)
    }
  })

  it('o símbolo do loading só se apaga com o cromo da cena já aceso no lugar dele', () => {
    expect(getSymbolFade(0)).toBe(1)
    expect(getSymbolFade(1)).toBe(0)
    for (let reveal = 0; reveal <= 1; reveal += 0.01) {
      const ratio = Math.min(1, reveal / LOADER_CROSSFADE.sceneEnd)
      const scene = ratio * ratio * (3 - 2 * ratio)
      // O que se vê com um por cima do outro nunca fica apagado no meio da troca.
      expect(1 - (1 - scene) * (1 - getSymbolFade(reveal))).toBeGreaterThan(0.9)
    }
    expect(ASCII_PARTICLE_VERTEX).toContain(`smoothstep(0.0, ${LOADER_CROSSFADE.sceneEnd}, reveal)`)
  })
})

describe('cromo em ASCII das peças', () => {
  const countGlyphs = (path: string) => path.split('M').length - 1

  it('começa escuro: só a malha de pontos e o contorno fino, sem mancha clara', () => {
    expect(composePieceGlyphs()).toHaveLength(GLYPH_TONES.length)
    const field = createChromeField(0, getLoaderLight(0))
    for (const { x, y, floor } of getPieceCells(56)) {
      expect(field(x, y)).toBeCloseTo(0.1)
      expect(getGlyphStage(getGlyphEnergy(getCellFloor(floor, 0)))).toBeLessThanOrEqual(1)
    }
  })

  it('a luz surge aos poucos, sem salto, e só cresce', () => {
    let previous = getLoaderLight(0)
    expect(previous).toBe(0)
    for (let time = 0; time < 3; time += 1 / 60) {
      const light = getLoaderLight(time)
      expect(light).toBeGreaterThanOrEqual(previous)
      expect(light - previous).toBeLessThan(0.04)
      previous = light
    }
    expect(previous).toBe(1)
  })

  it('com a luz toda, tem as formas do prisma grande, com a malha de pontos dominando', () => {
    for (const time of [0, 1, 2, 3, 4, 5]) {
      const field = createChromeField(time)
      const counts = [0, 0, 0, 0]
      for (const { x, y, floor } of getPieceCells(56)) counts[Math.round(getGlyphStage(getGlyphEnergy(Math.max(field(x, y), floor))))]!++
      for (const count of counts) expect(count).toBeGreaterThan(8)
      expect(counts[0]!).toBeGreaterThan(counts[1]! + counts[2]! + counts[3]!)
    }
  })

  it('as manchas se fundem: o brilho não dá degrau em ponto nenhum da peça', () => {
    const step = 2e-4
    for (const time of [0, 1.3, 2.9, 4.4]) {
      const field = createChromeField(time)
      for (let y = -0.6; y < 0.33; y += 0.03) {
        let previous = field(-0.55, y)
        for (let x = -0.55; x < 0.55; x += step) {
          const next = field(x, y)
          expect(Math.abs(next - previous)).toBeLessThan(0.005)
          previous = next
        }
      }
    }
  })

  it('um símbolo vira o outro aos poucos: ponto, traço, + e *', () => {
    expect([0, 0.6, 0.845, 1].map(getGlyphStage)).toEqual([0, 1, 2, 3])
    let previous = 0
    for (let energy = 0; energy <= 1; energy += 1e-3) {
      const stage = getGlyphStage(energy)
      expect(stage).toBeGreaterThanOrEqual(previous)
      expect(stage - previous).toBeLessThan(0.03)
      previous = stage
    }
  })

  it('o primeiro quadro do servidor tem a malha exata do canvas em qualquer altura de peça', () => {
    const getKey = (cell: { row: number; column: number; floor: number; bevelAngle: number | null }) => [cell.row, cell.column, cell.floor, cell.bevelAngle].join('|')
    const all = getPieceCells(FIRST_FRAME_ROWS)
    for (const rowCount of [18.3, 24, 41.24, 48.9, 99.5]) {
      const lastRow = Math.ceil(rowCount - 0.5)
      expect(getPieceCells(rowCount).map(getKey)).toEqual(all.filter(({ row }) => row < lastRow).map(getKey))
    }
  })

  it('o caminho do primeiro quadro desenha cada célula uma vez', () => {
    const [dots, strokes] = composePieceGlyphs(40)
    const dotCount = [...dots!.matchAll(/h(\d+)\.01/g)].reduce((sum, [, length]) => sum + Number(length) + 1, 0)
    expect(dotCount + countGlyphs(strokes!)).toBe(getPieceCells(40).length)
  })

  it('o script da página escolhe a mesma célula que a cena', () => {
    for (const isMobile of [true, false]) {
      for (const cpuCount of [2, 4, 6, 8, 16]) {
        let cell = ''
        const page = { documentElement: { style: { setProperty: (_: string, value: string) => { cell = value } } } }
        // eslint-disable-next-line no-new-func
        new Function('document', 'matchMedia', 'navigator', composeCellScript())(page, () => ({ matches: isMobile }), { hardwareConcurrency: cpuCount })
        expect(cell).toBe(`${PRISM_CELL_PX[getInitialTier({ isMobile, cpuCount })]}px`)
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
