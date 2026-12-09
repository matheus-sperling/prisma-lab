import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import {
  LOADER_DOT_COUNT,
  composeLoaderLayout,
  composeSpinnerDots,
  composeTriangleCells,
  getCellCenter,
  getDotWeight,
  getLoaderFrame,
  getSpinnerHead,
  getStrokeGlyph,
} from '../app/utils/ascii-loader'
import { INTRO_CAMERA_POSE, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, getFittedFov, projectIntroFaceCorners } from '../app/utils/prism-scene/model'

const SCREENS = { desktop: [1440, 900], wide: [2560, 1080], phone: [390, 844] } as const

describe('loading em ASCII da abertura: onde o prisma vai acender', () => {
  it('bate com a projeção do three.js da câmera da abertura, em pé e deitada', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const aspect = width / height
      const camera = new PerspectiveCamera(getFittedFov(INTRO_CAMERA_POSE.fov, aspect), aspect, 0.1, 100)
      camera.position.set(...INTRO_CAMERA_POSE.position)
      camera.lookAt(new Vector3(...INTRO_CAMERA_POSE.target))
      camera.updateMatrixWorld()
      const face: [number, number][] = [[0, PRISM_HEIGHT * 2 / 3], [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3], [PRISM_SIDE / 2, -PRISM_HEIGHT / 3]]
      const corners = projectIntroFaceCorners(width, height)
      face.forEach(([x, y], index) => {
        const point = new Vector3(x, y, PRISM_DEPTH / 2).project(camera)
        expect(corners[index]!.x).toBeCloseTo((point.x * 0.5 + 0.5) * width, 3)
        expect(corners[index]!.y).toBeCloseTo((0.5 - point.y * 0.5) * height, 3)
      })
    }
  })

  it('fica centrado e cabe na tela', () => {
    for (const [width, height] of Object.values(SCREENS)) {
      const [apex, left, right] = projectIntroFaceCorners(width, height)
      expect((apex.y + left.y) / 2).toBeCloseTo(height / 2, 3)
      expect((left.x + right.x) / 2).toBeCloseTo(width / 2, 3)
      expect(left.x).toBeGreaterThan(0)
      expect(right.x).toBeLessThan(width)
    }
  })
})

describe('loading em ASCII da abertura: o círculo de pontos', () => {
  it('tem 12 pontos no círculo, o primeiro no topo', () => {
    const dots = composeSpinnerDots({ x: 100, y: 100 }, 50)
    expect(dots).toHaveLength(LOADER_DOT_COUNT)
    expect(dots[0]!.x).toBeCloseTo(100)
    expect(dots[0]!.y).toBeCloseTo(50)
    for (const dot of dots) expect(Math.hypot(dot.x - 100, dot.y - 100)).toBeCloseTo(50)
  })

  it('a cabeça dá uma volta por segundo e é o ponto mais forte, caindo pela cauda', () => {
    expect(getSpinnerHead(1000)).toBeCloseTo(LOADER_DOT_COUNT)
    const head = 5
    expect(getDotWeight(5, head)).toBe(1)
    expect(getDotWeight(4, head)).toBeGreaterThan(getDotWeight(3, head))
    expect(getDotWeight(6, head)).toBeLessThan(getDotWeight(3, head))
  })

  it('traça o glifo na direção do voo, em passos de 45°', () => {
    expect(getStrokeGlyph(1, 0)).toBe('-')
    expect(getStrokeGlyph(0, 1)).toBe('|')
    expect(getStrokeGlyph(1, -1)).toBe('/')
    expect(getStrokeGlyph(1, 1)).toBe('\\')
    expect(getStrokeGlyph(-1, 1)).toBe('/')
  })
})

describe('loading em ASCII da abertura: vira o prisma', () => {
  const [width, height] = SCREENS.desktop
  const grid = { cell: 7, height }
  const corners = projectIntroFaceCorners(width, height)
  const layout = composeLoaderLayout(corners, grid)

  it('preenche o triângulo só com células da grade da cena', () => {
    const cells = composeTriangleCells(corners, grid)
    expect(cells.length).toBeGreaterThan(500)
    const [apex, left, right] = corners
    for (const cell of cells) {
      const point = getCellCenter(grid, cell.column, cell.row)
      expect(point.y).toBeGreaterThanOrEqual(apex.y - 0.001)
      expect(point.y).toBeLessThanOrEqual(left.y + 0.001)
      expect(point.x).toBeGreaterThanOrEqual(left.x - 0.001)
      expect(point.x).toBeLessThanOrEqual(right.x + 0.001)
      expect(Number.isInteger(cell.column) && Number.isInteger(cell.row)).toBe(true)
    }
    expect(layout.particles).toHaveLength(cells.length)
  })

  it('girando, só acende células perto do círculo', () => {
    const frame = getLoaderFrame(layout, 400, 0)
    expect(frame.length).toBeGreaterThan(LOADER_DOT_COUNT)
    for (const cell of frame) {
      const point = getCellCenter(grid, cell.column, cell.row)
      const distance = Math.hypot(point.x - layout.center.x, point.y - layout.center.y)
      expect(Math.abs(distance - layout.radius)).toBeLessThanOrEqual(layout.dotRadius + grid.cell)
    }
  })

  it('no começo da transformação as partículas ainda estão nos pontos do círculo', () => {
    for (const cell of getLoaderFrame(layout, 1200, 0.001)) {
      const point = getCellCenter(grid, cell.column, cell.row)
      const distance = Math.hypot(point.x - layout.center.x, point.y - layout.center.y)
      expect(Math.abs(distance - layout.radius)).toBeLessThanOrEqual(layout.dotRadius + grid.cell)
    }
  })

  it('no fim cada célula do prisma tem um ponto `.` e nada fica fora dele', () => {
    const frame = getLoaderFrame(layout, 2000, 1)
    const expected = new Set(composeTriangleCells(corners, grid).map(cell => `${cell.column}:${cell.row}`))
    expect(frame).toHaveLength(expected.size)
    for (const cell of frame) {
      expect(expected.has(`${cell.column}:${cell.row}`)).toBe(true)
      expect(cell.glyph).toBe('.')
    }
  })

  it('no meio do caminho as partículas correm como traços', () => {
    const glyphs = new Set(getLoaderFrame(layout, 1400, 0.5).map(cell => cell.glyph))
    expect([...glyphs].some(glyph => ['-', '/', '|', '\\'].includes(glyph))).toBe(true)
  })
})
