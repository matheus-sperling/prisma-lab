import { describe, expect, it } from 'vitest'
import { ASCII_WORDMARK } from '../app/utils/ascii-wordmark'
import { evaluateChromeLuminance, evaluateLiquidWave, getPrismGlyphColor, getPrismGlyphSpec, composeClassicMShape, composeGridLayout, composeIntegralTable, getAreaCoverage, snapStraightEdges, squareRectangleCorners, widenMLegs } from '../app/utils/ascii-wordmark-renderer'

describe('getPrismGlyphSpec', () => {
  it('desenha ponto quando a energia está abaixo do limiar dos traços', () => {
    const glyph = getPrismGlyphSpec(0.2, 0.3, 1, 0)
    expect(glyph.kind).toBe('dot')
    expect(glyph.size).toBeGreaterThan(0.1)
  })

  it('arredonda o traço direcional em passos de 45 graus seguindo o fluxo', () => {
    const horizontal = getPrismGlyphSpec(0.5, 0.6, 0.98, 0.1)
    expect(horizontal.kind).toBe('dash')
    expect(Math.abs(horizontal.directionX)).toBeCloseTo(1, 5)
    expect(Math.abs(horizontal.directionY)).toBeCloseTo(0, 5)

    const diagonal = getPrismGlyphSpec(0.5, 0.6, 0.7, 0.72)
    expect(diagonal.kind).toBe('dash')
    expect(Math.abs(diagonal.directionX)).toBeCloseTo(Math.SQRT1_2, 5)
    expect(Math.abs(diagonal.directionY)).toBeCloseTo(Math.SQRT1_2, 5)
  })

  it('sobe para cruz e estrela nas altas luzes do cromo', () => {
    expect(getPrismGlyphSpec(0.8, 0.84, 1, 0).kind).toBe('cross')
    expect(getPrismGlyphSpec(0.95, 0.95, 1, 0).kind).toBe('star')
  })
})

describe('ondas líquidas e cromo do letreiro', () => {
  it('varia altura e inclinação ao longo do tempo e da posição', () => {
    const start = evaluateLiquidWave(0.5, -0.3, 0)
    const later = evaluateLiquidWave(0.5, -0.3, 1.5)
    expect(start.height).not.toBeCloseTo(later.height, 3)
    expect(start.gradientX).not.toBeCloseTo(later.gradientX, 3)
  })

  it('mantém luminância dentro de 0..1 e colore sombras em cromo frio e altas luzes em verde-claro', () => {
    const shadow = evaluateChromeLuminance(0, 0, 1)
    const tilted = evaluateChromeLuminance(0.35, 0.25, Math.sqrt(1 - 0.35 * 0.35 - 0.25 * 0.25))
    expect(shadow).toBeGreaterThan(0.04)
    expect(shadow).toBeLessThanOrEqual(1)
    expect(tilted).toBeGreaterThan(0.04)
    expect(tilted).toBeLessThanOrEqual(1)

    const lowColor = getPrismGlyphColor(0.2, 0)
    const highColor = getPrismGlyphColor(0.9, 0)
    expect(lowColor).toMatch(/^rgb\(/)
    expect(highColor).toMatch(/^rgb\(/)
    expect(lowColor).not.toBe(highColor)
  })
})

describe('snapStraightEdges', () => {
  it('decide a coluna da borda reta de uma haste em cheia ou vazia, sem fileira translúcida', () => {
    // Haste de x 0.4..3.6 em 4 linhas: coluna 0 com 0,6 e coluna 3 com 0,4; miolo cheio.
    const columns = 5
    const rows = 4
    const coverage = new Float32Array(columns * rows)
    for (let row = 0; row < rows; row++) coverage.set([0.6, 1, 1, 0.4, 0], row * columns)
    const snapped = snapStraightEdges(coverage, columns, rows)
    for (let row = 0; row < rows; row++) {
      expect(snapped[row * columns]).toBe(1)
      expect(snapped[row * columns + 3]).toBe(0)
    }
  })

  it('não mexe em células de diagonal, que não formam uma borda reta', () => {
    const columns = 4
    const rows = 4
    const coverage = new Float32Array(columns * rows)
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) coverage[row * columns + column] = column < row ? 1 : column === row ? 0.5 : 0
    }
    expect(Array.from(snapStraightEdges(coverage, columns, rows))).toEqual(Array.from(coverage))
  })
})

describe('squareRectangleCorners', () => {
  // Cobertura de um retângulo de x 0.6..4.4 e y 0.5..3 numa grade 6×4 (bordas no meio das células).
  const composeRectangleCoverage = (columns: number, rows: number, left: number, right: number, top: number, bottom: number) => {
    const coverage = new Float32Array(columns * rows)
    for (let row = 0; row < rows; row++) {
      const fractionY = Math.max(0, Math.min(row + 1, bottom) - Math.max(row, top))
      for (let column = 0; column < columns; column++) {
        const fractionX = Math.max(0, Math.min(column + 1, right) - Math.max(column, left))
        coverage[row * columns + column] = fractionX * fractionY
      }
    }
    return coverage
  }

  it('dá aos cantos de um retângulo a mesma cobertura das bordas vizinhas, sem degrau na base', () => {
    const coverage = composeRectangleCoverage(6, 4, 0.6, 4.4, 0.5, 3)
    const squared = squareRectangleCorners(coverage, 6, 4)
    // Canto superior esquerdo: borda de cima 0.5 e borda esquerda 0.4 → fica com 0.4, não 0.2.
    expect(squared[0]).toBeCloseTo(0.4, 5)
    expect(squared[4]).toBeCloseTo(0.4, 5)
    // Bordas e miolo não mudam.
    expect(squared[1]).toBeCloseTo(0.5, 5)
    expect(squared[6]).toBeCloseTo(0.4, 5)
    expect(squared[7]).toBeCloseTo(1, 5)
  })

  it('não engorda bordas diagonais, onde a cobertura não é o produto das vizinhas', () => {
    const columns = 6
    const rows = 6
    const coverage = new Float32Array(columns * rows)
    // Meio-plano abaixo da diagonal y = x: células da diagonal com metade da área.
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        coverage[row * columns + column] = row > column ? 1 : row === column ? 0.5 : 0
      }
    }
    const squared = squareRectangleCorners(coverage, columns, rows)
    expect(Array.from(squared)).toEqual(Array.from(coverage))
  })
})

describe('getAreaCoverage', () => {
  // Máscara 4×2: as duas colunas da esquerda com tinta.
  const values = Float32Array.from([1, 1, 0, 0, 1, 1, 0, 0])
  const table = composeIntegralTable(values, 4, 2)

  it('dá a média exata da tinta num retângulo com bordas fracionárias', () => {
    expect(getAreaCoverage(table, 4, 2, 0, 0, 4, 2)).toBeCloseTo(0.5, 9)
    expect(getAreaCoverage(table, 4, 2, 1.5, 0, 2.5, 2)).toBeCloseTo(0.5, 9)
    expect(getAreaCoverage(table, 4, 2, 1.75, 0.5, 2.75, 1.5)).toBeCloseTo(0.25, 9)
  })

  it('cobre igual os dois lados de uma faixa simétrica, em qualquer fase', () => {
    for (const offset of [0, 0.2, 0.37, 0.5]) {
      const leftCell = getAreaCoverage(table, 4, 2, 1.5 - offset, 0, 2.5 - offset, 2)
      const rightCell = getAreaCoverage(table, 4, 2, 1.5 + offset, 0, 2.5 + offset, 2)
      expect(leftCell + rightCell).toBeCloseTo(1, 9)
    }
  })
})

describe('composeGridLayout', () => {
  const metrics = {
    width: 482,
    height: 240,
    letterCenterX: 34.7,
    letterAdvance: 81.3,
    lines: [{ capTop: 2.4, baseline: 103.9 }, { capTop: 136.8, baseline: 238.3 }],
  }

  it('encaixa cada letra num número inteiro de colunas com o centro numa divisa ou no meio de uma célula', () => {
    for (const targetCell of [5.2, 6.9, 8, 9.4, 11.7, 14.3]) {
      const layout = composeGridLayout(metrics, targetCell)
      const lettersInColumns = metrics.letterAdvance / layout.cellWidth
      expect(lettersInColumns).toBeCloseTo(Math.round(lettersInColumns), 6)
      const centerInColumns = (metrics.letterCenterX - layout.originX) / layout.cellWidth
      expect((centerInColumns * 2) % 1).toBeCloseTo(0, 6)
      // A divisa entre letras cai no meio de uma coluna, para o vão entre elas virar uma coluna vazia.
      const boundaryInColumns = centerInColumns + lettersInColumns / 2
      expect(boundaryInColumns % 1).toBeCloseTo(0.5, 6)
      expect(layout.originX).toBeLessThanOrEqual(0)
      expect(layout.originX + layout.columns * layout.cellWidth).toBeGreaterThanOrEqual(metrics.width)
    }
  })

  it('põe o topo e a base das maiúsculas de cada linha exatamente nas divisas das linhas da grade', () => {
    for (const targetCell of [5.2, 6.9, 8, 9.4, 11.7, 14.3]) {
      const layout = composeGridLayout(metrics, targetCell)
      for (const line of metrics.lines) {
        const topRow = layout.rowCenters.findIndex(center => center > line.capTop)
        expect(layout.rowCenters[topRow]! - layout.cellHeight / 2).toBeCloseTo(line.capTop, 6)
        const bottomRow = Array.from(layout.rowCenters).findLastIndex(center => center < line.baseline)
        expect(layout.rowCenters[bottomRow]! + layout.cellHeight / 2).toBeCloseTo(line.baseline, 6)
      }
      // Só as linhas dentro das maiúsculas recebem tinta.
      layout.rowCenters.forEach((center, row) => {
        const isInsideCaps = metrics.lines.some(line => center > line.capTop && center < line.baseline)
        expect(layout.capRowMask[row]).toBe(isInsideCaps ? 1 : 0)
      })
    }
  })
})

describe('composeClassicMShape', () => {
  it('mantém as duas hastes verticais retas, iguais e encaixadas na caixa da fonte', () => {
    const shape = composeClassicMShape(100, 320, 40, 320, 54)
    expect(shape.leftStem.x).toBe(100)
    expect(shape.leftStem.y).toBe(40)
    expect(shape.leftStem.height).toBe(280)
    expect(shape.rightStem.x + shape.rightStem.width).toBeCloseTo(320, 6)
    expect(shape.rightStem.y).toBe(40)
    expect(shape.rightStem.height).toBe(280)
    expect(shape.leftStem.width).toBeCloseTo(shape.rightStem.width, 6)
    expect(shape.leftStem.width).toBeLessThanOrEqual(220 * 0.215 + 1e-6)
  })

  it('desenha o V central espelhado encostando na base, sem haste vertical pendurada', () => {
    const shape = composeClassicMShape(100, 320, 40, 320, 54)
    const center = 210
    expect(shape.centerV).toHaveLength(9)
    for (const point of shape.centerV) {
      expect(point.x).toBeGreaterThanOrEqual(100)
      expect(point.x).toBeLessThanOrEqual(320)
      expect(point.y).toBeGreaterThanOrEqual(40)
      expect(point.y).toBeLessThanOrEqual(320)
    }
    expect(shape.centerV[1]!.x).toBeCloseTo(center, 6)
    expect(shape.centerV[1]!.y).toBeCloseTo(40 + 280 * 0.65, 6)
    expect(shape.centerV[5]!.y).toBeCloseTo(320, 6)
    expect(shape.centerV[6]!.y).toBeCloseTo(320, 6)
    expect((shape.centerV[5]!.x + shape.centerV[6]!.x) / 2).toBeCloseTo(center, 6)
    const apexWidth = shape.centerV[5]!.x - shape.centerV[6]!.x
    expect(apexWidth).toBeGreaterThan(0)
    expect(apexWidth).toBeLessThan(shape.leftStem.width)

    for (const [indexA, indexB] of [[0, 2], [3, 8], [4, 7], [5, 6]] as const) {
      expect((shape.centerV[indexA]!.x + shape.centerV[indexB]!.x) / 2).toBeCloseTo(center, 6)
      expect(shape.centerV[indexA]!.y).toBeCloseTo(shape.centerV[indexB]!.y, 6)
    }
  })

  it('mantém as diagonais do V paralelas e os vãos triangulares abertos até a base', () => {
    const shape = composeClassicMShape(100, 320, 40, 320, 54)
    const innerSlope = (shape.centerV[1]!.x - shape.centerV[0]!.x) / (shape.centerV[1]!.y - shape.centerV[0]!.y)
    const outerSlope = (shape.centerV[6]!.x - shape.centerV[7]!.x) / (shape.centerV[6]!.y - shape.centerV[7]!.y)
    expect(outerSlope).toBeCloseTo(innerSlope, 5)
    const lowerGap = shape.centerV[6]!.x - (shape.leftStem.x + shape.leftStem.width)
    expect(lowerGap).toBeGreaterThan(shape.leftStem.width * 0.6)
  })

  it('limita a espessura da haste quando a fonte reserva é grossa demais e mantém o encontro dentro da letra', () => {
    const thickFontShape = composeClassicMShape(100, 320, 40, 320, 120)
    expect(thickFontShape.leftStem.width).toBeCloseTo(220 * 0.215, 6)
    expect(thickFontShape.centerV[7]!.y).toBeGreaterThanOrEqual(40 + thickFontShape.leftStem.width * 0.5)
    expect(thickFontShape.centerV[7]!.y).toBeLessThan(320)

    const narrowBoxShape = composeClassicMShape(100, 220, 40, 320, 40)
    expect(narrowBoxShape.centerV[7]!.y).toBeGreaterThanOrEqual(40 + narrowBoxShape.leftStem.width * 0.5)
    expect(narrowBoxShape.centerV[7]!.y).toBeLessThanOrEqual(320)

    const wideBoxShape = composeClassicMShape(100, 420, 40, 130, 40)
    expect(wideBoxShape.centerV[7]!.y).toBeGreaterThanOrEqual(40 + wideBoxShape.leftStem.width * 0.5)
    expect(wideBoxShape.centerV[7]!.y).toBeLessThanOrEqual(130)
  })
})

describe('widenMLegs', () => {
  // Grade de 14 colunas: a letra 0 ocupa 0–6 e o M (letra 1) ocupa 7–13; 4 linhas, 3 delas dentro das maiúsculas.
  const columns = 14
  const rows = 4
  const layout = { columns, rows, originX: 0, cellWidth: 10, cellHeight: 10, rowCenters: Float64Array.from([5, 15, 25, 35]) }
  const field = { letterCenterX: 35, letterAdvance: 70, lines: [{ capTop: 10, baseline: 40 }] }

  it('engrossa as pernas do M para pelo menos 3 colunas cheias nas linhas das maiúsculas', () => {
    const coverage = new Float32Array(columns * rows)
    for (let row = 1; row < rows; row++) {
      coverage[row * columns + 7] = 1
      coverage[row * columns + 8] = 0.4
      coverage[row * columns + 12] = 0.4
      coverage[row * columns + 13] = 1
      coverage[row * columns + 2] = 1
    }
    const widened = widenMLegs(coverage, layout, field, 1)
    for (let row = 1; row < rows; row++) {
      for (const column of [7, 8, 9, 11, 12, 13]) expect(widened[row * columns + column]).toBe(1)
      expect(widened[row * columns + 10]).toBe(0)
      expect(widened[row * columns + 2]).toBe(1)
      expect(widened[row * columns + 3]).toBe(0)
    }
    for (let column = 0; column < columns; column++) expect(widened[column]).toBe(0)
    expect(coverage[1 * columns + 8]).toBeCloseTo(0.4, 6)
  })

  it('não mexe no M estreito demais para ter as pernas e o vão entre elas', () => {
    const coverage = new Float32Array(columns * rows)
    for (let row = 1; row < rows; row++) {
      coverage[row * columns + 8] = 1
      coverage[row * columns + 13] = 1
    }
    expect(Array.from(widenMLegs(coverage, layout, field, 1))).toEqual(Array.from(coverage))
  })
})

describe('ASCII_WORDMARK', () => {
  it('não tem espaço no fim das linhas nem caracteres fora do alfabeto do letreiro', () => {
    for (const line of ASCII_WORDMARK.split('\n')) expect(line).toBe(line.trimEnd())
    expect(ASCII_WORDMARK).toMatch(/^[ .,'"\-~:;=+*xoO#%@\n]+$/)
  })
})
