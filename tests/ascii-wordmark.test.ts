import { describe, expect, it } from 'vitest'
import { ASCII_WORDMARK } from '../app/utils/ascii-wordmark'
import { evaluateChromeLuminance, evaluateLiquidWave, getPrismGlyphColor, getPrismGlyphSpec, composeGridLayout, composeIntegralTable, getAreaCoverage, snapLegToColumns, squareRectangleCorners } from '../app/utils/ascii-wordmark-renderer'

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

describe('snapLegToColumns', () => {
  // Grade 7×4 de células 1×1; perna de 2 colunas de largura centrada no meio da coluna 3 (x 2.5..4.5), da linha 1 à base.
  const layout = {
    columns: 7,
    rows: 4,
    originX: 0,
    cellWidth: 1,
    cellHeight: 1,
    rowCenters: Float64Array.from([0.5, 1.5, 2.5, 3.5]),
    capRowMask: Uint8Array.from([1, 1, 1, 1]),
  }
  const composeLegCoverage = (left: number, right: number, top: number) => {
    const coverage = new Float32Array(layout.columns * layout.rows)
    for (let row = 0; row < layout.rows; row++) {
      const fractionY = Math.max(0, Math.min(row + 1, 4) - Math.max(row, top))
      for (let column = 0; column < layout.columns; column++) {
        coverage[row * layout.columns + column] = Math.max(0, Math.min(column + 1, right) - Math.max(column, left)) * fractionY
      }
    }
    return coverage
  }
  const getRow = (coverage: Float32Array, row: number) => Array.from(coverage.slice(row * layout.columns, (row + 1) * layout.columns))

  it('troca a coluna cheia com duas meias apagadas por três colunas cheias quando o centro cai no meio de uma coluna', () => {
    const coverage = composeLegCoverage(2.5, 4.5, 1)
    expect(getRow(coverage, 2)).toEqual([0, 0, 0.5, 1, 0.5, 0, 0])
    const snapped = snapLegToColumns(coverage, layout, { left: 2.5, right: 4.5, top: 1, bottom: 4 })
    for (const row of [1, 2, 3]) expect(getRow(snapped, row)).toEqual([0, 0, 1, 1, 1, 0, 0])
    expect(getRow(snapped, 0)).toEqual(getRow(coverage, 0))
  })

  it('mantém duas colunas cheias quando o centro cai numa divisa e apaga as que a perna só raspava', () => {
    const coverage = composeLegCoverage(1.9, 4.1, 1)
    const snapped = snapLegToColumns(coverage, layout, { left: 1.9, right: 4.1, top: 1, bottom: 4 })
    for (const row of [1, 2, 3]) expect(getRow(snapped, row)).toEqual([0, 0, 1, 1, 0, 0, 0])
  })
})

describe('ASCII_WORDMARK', () => {
  it('não tem espaço no fim das linhas nem caracteres fora do alfabeto do letreiro', () => {
    for (const line of ASCII_WORDMARK.split('\n')) expect(line).toBe(line.trimEnd())
    expect(ASCII_WORDMARK).toMatch(/^[ .,'"\-~:;=+*xoO#%@\n]+$/)
  })
})
