import { describe, expect, it } from 'vitest'
import { PORTFOLIO } from '../shared/data/portfolio'
import {
  MAX_GLYPHS_PER_LABEL,
  MAX_LABEL_GLYPH_INSTANCES,
  RAY_LABEL_ATLAS_COLUMNS,
  RAY_LABEL_ATLAS_ROWS,
  RAY_LABEL_HORIZONTAL_PADDING_PX,
  RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX,
  STAGE_LABEL_CAPSULE_HEIGHT_PX,
  STAGE_LABEL_FONT_SIZE_PX,
  STAGE_LABEL_HORIZONTAL_PADDING_PX,
  STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX,
  STAGE_LABEL_SECONDARY_FONT_SIZE_PX,
  composeRayLabelGlyphs,
  composeRayLabelText,
  composeStageLabelGlyphs,
  getRayLabelEmphasis,
  getRayLabelGlyphEntry,
  getRayLabelInk,
  getStageLabelInk,
} from '../app/utils/prism-scene/ray-label-atlas'

describe('formatação e atlas óptico das etiquetas dos raios', () => {
  it('formata o ativo em maiúsculas e a variação em pt-BR com seta de alta ou queda', () => {
    expect(composeRayLabelText('doge', 7.19)).toEqual({ assetText: 'DOGE', changeText: '↑ 7,19%', isUp: true })
    expect(composeRayLabelText('ARB', -5.3)).toEqual({ assetText: 'ARB', changeText: '↓ 5,30%', isUp: false })
    expect(composeRayLabelText('USDC', 0)).toEqual({ assetText: 'USDC', changeText: '↑ 0,00%', isUp: true })
    expect(composeRayLabelText('BTC', Number.NaN)).toEqual({ assetText: 'BTC', changeText: '↑ 0,00%', isUp: true })
    expect(composeRayLabelText('ETH', Number.POSITIVE_INFINITY)).toEqual({ assetText: 'ETH', changeText: '↑ 0,00%', isUp: true })
    expect(composeRayLabelText('SOL', -0)).toEqual({ assetText: 'SOL', changeText: '↑ 0,00%', isUp: true })
  })

  it('cobre todos os caracteres das 40 moedas e dos números em células únicas da grade 8×8 com UV compatível com flipY', () => {
    const usedCells = new Set<string>()
    for (const coin of PORTFOLIO) {
      for (const character of coin.asset.toUpperCase()) {
        const entry = getRayLabelGlyphEntry(character, 'semibold')
        expect(entry, `glifo ausente para ${coin.asset}: ${character}`).not.toBeNull()
        expect(entry!.column).toBeGreaterThanOrEqual(0)
        expect(entry!.column).toBeLessThan(RAY_LABEL_ATLAS_COLUMNS)
        expect(entry!.row).toBeGreaterThanOrEqual(0)
        expect(entry!.row).toBeLessThan(RAY_LABEL_ATLAS_ROWS)
        expect(entry!.u0).toBeCloseTo(entry!.column / RAY_LABEL_ATLAS_COLUMNS, 6)
        expect(entry!.uWidth).toBeCloseTo(1 / RAY_LABEL_ATLAS_COLUMNS, 6)
        // CanvasTexture usa flipY = true: a linha 0 (topo do canvas) fica em v = 1 - 1/rows..1.
        expect(entry!.v0).toBeCloseTo(1 - (entry!.row + 1) / RAY_LABEL_ATLAS_ROWS, 6)
        expect(entry!.vHeight).toBeCloseTo(1 / RAY_LABEL_ATLAS_ROWS, 6)
        usedCells.add(`semibold:${character}:${entry!.column},${entry!.row}`)
      }
    }
    const metricCharacters = '0123456789↑↓,%+-·.():/•'
    const allCells = new Set<string>()
    for (const character of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      const entry = getRayLabelGlyphEntry(character, 'semibold')!
      const cellKey = `${entry.column},${entry.row}`
      expect(allCells.has(cellKey), `célula duplicada para semibold ${character}`).toBe(false)
      allCells.add(cellKey)
    }
    for (const character of metricCharacters) {
      const entry = getRayLabelGlyphEntry(character, 'medium')
      expect(entry, `glifo ausente para métrica: ${character}`).not.toBeNull()
      const cellKey = `${entry!.column},${entry!.row}`
      expect(allCells.has(cellKey), `célula duplicada para medium ${character}`).toBe(false)
      allCells.add(cellKey)
    }
    expect(usedCells.size).toBeGreaterThan(0)
  })

  it('centraliza a faixa de caracteres no ponto zero, cresce revealOrder da esquerda para a direita e cabe no limite de instâncias', () => {
    const advancePx = 8
    const result = composeRayLabelGlyphs('DOGE', 7.19, advancePx)
    // D O G E ↑ 7 , 1 9 % = 10 glifos visíveis (sem desperdiçar quad em espaço).
    expect(result.glyphs).toHaveLength(10)
    expect(result.glyphs.slice(0, 4).every(item => item.tone === 'asset')).toBe(true)
    expect(result.glyphs.slice(4).every(item => item.tone === 'up')).toBe(true)
    // Centro geométrico do texto próximo a zero.
    const firstCenter = result.glyphs[0]!.offsetAlong
    const lastCenter = result.glyphs[result.glyphs.length - 1]!.offsetAlong
    expect(firstCenter + lastCenter).toBeCloseTo(0, 4)
    expect(result.glyphs[0]!.revealOrder).toBe(0)
    expect(result.glyphs[result.glyphs.length - 1]!.revealOrder).toBe(1)
    for (let index = 1; index < result.glyphs.length; index++) {
      expect(result.glyphs[index]!.offsetAlong).toBeGreaterThan(result.glyphs[index - 1]!.offsetAlong)
      expect(result.glyphs[index]!.revealOrder).toBeGreaterThan(result.glyphs[index - 1]!.revealOrder)
    }
    expect(result.capsuleWidthPx).toBeCloseTo(result.totalWidthPx + RAY_LABEL_HORIZONTAL_PADDING_PX * 2, 5)
    expect(result.assetWidthPx).toBeGreaterThan(0)
    expect(result.assetWidthPx).toBeLessThan(result.totalWidthPx)

    // Maior nome da carteira com variação extrema ainda cabe em MAX_GLYPHS_PER_LABEL.
    const longest = composeRayLabelGlyphs('MARSCOIN', -1234.56, advancePx)
    expect(longest.glyphs.length).toBeLessThanOrEqual(MAX_GLYPHS_PER_LABEL)
    expect(longest.glyphs.slice(8).every(item => item.tone === 'down')).toBe(true)
    // Texto sintético acima do teto é truncado com segurança em MAX_GLYPHS_PER_LABEL.
    const overflow = composeRayLabelGlyphs('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 999999.99, advancePx)
    expect(overflow.glyphs).toHaveLength(MAX_GLYPHS_PER_LABEL)

    // Secundária com cotação válida inclui sigla + variação com cápsula mais estreita que destaque.
    const secondary = composeRayLabelGlyphs('DOGE', 7.19, 6.2, 'secondary')
    expect(secondary.glyphs).toHaveLength(10)
    expect(secondary.glyphs.slice(0, 4).every(item => item.tone === 'asset')).toBe(true)
    expect(secondary.glyphs.slice(4).every(item => item.tone === 'up')).toBe(true)
    expect(secondary.capsuleWidthPx).toBeCloseTo(secondary.totalWidthPx + RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX * 2, 5)
    expect(secondary.capsuleWidthPx).toBeLessThan(result.capsuleWidthPx)

    // Cotação ausente ou não finita cai só na sigla nos dois tiers.
    for (const tier of ['featured', 'secondary'] as const) {
      for (const invalid of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
        const onlyAsset = composeRayLabelGlyphs('DOGE', invalid, advancePx, tier)
        expect(onlyAsset.glyphs).toHaveLength(4)
        expect(onlyAsset.glyphs.every(item => item.tone === 'asset')).toBe(true)
      }
    }

    // Orçamento comporta todas as 40 moedas da carteira com variação de dois dígitos simultaneamente.
    const totalPortfolioGlyphs = PORTFOLIO.reduce(
      (sum, coin) => sum + composeRayLabelGlyphs(coin.asset, -99.99, 6.2, 'secondary').glyphs.length,
      0,
    )
    expect(MAX_LABEL_GLYPH_INSTANCES).toBeGreaterThanOrEqual(600)
    expect(totalPortfolioGlyphs).toBeLessThan(MAX_LABEL_GLYPH_INSTANCES)
  })

  it('tinge o ativo com a cor do raio (mais forte nas secundárias) e pinta variações em verde e vermelho luminosos', () => {
    const greenRay = getRayLabelInk('asset', [0.7, 0.93, 0.52])
    const pinkRay = getRayLabelInk('asset', [0.94, 0.63, 0.71])
    expect(greenRay[1]).toBeGreaterThan(pinkRay[1])
    expect(pinkRay[0]).toBeGreaterThan(greenRay[0])
    expect(Math.min(...greenRay)).toBeGreaterThan(0.7)

    // Secundária puxa mais para a cor prismática do raio (mais afastada do branco puro).
    const secondaryGreen = getRayLabelInk('asset', [0.7, 0.93, 0.52], 'secondary')
    expect(secondaryGreen[2]).toBeLessThan(greenRay[2])

    const upInk = getRayLabelInk('up', [0.5, 0.5, 0.5])
    const downInk = getRayLabelInk('down', [0.5, 0.5, 0.5])
    expect(upInk[1]).toBeGreaterThan(upInk[0])
    expect(downInk[0]).toBeGreaterThan(downInk[1])

    const secondaryUpInk = getRayLabelInk('up', [0.5, 0.5, 0.5], 'secondary')
    const secondaryDownInk = getRayLabelInk('down', [0.5, 0.5, 0.5], 'secondary')
    expect(secondaryUpInk[1]).toBeGreaterThan(secondaryUpInk[0])
    expect(secondaryUpInk[1]).toBeLessThan(upInk[1])
    expect(secondaryDownInk[0]).toBeGreaterThan(secondaryDownInk[1])
    expect(secondaryDownInk[0]).toBeLessThan(downInk[0])
  })

  it('mantém os destaques em brilho cheio e as secundárias mais sutis em repouso, acendendo apenas o raio sob o cursor', () => {
    const featuredResting = getRayLabelEmphasis(false, 'featured')
    const featuredHovered = getRayLabelEmphasis(true, 'featured')
    const secondaryResting = getRayLabelEmphasis(false, 'secondary')
    const secondaryHovered = getRayLabelEmphasis(true, 'secondary')
    expect(featuredResting.opacityScale).toBe(1)
    expect(featuredHovered.opacityScale).toBe(1)
    expect(featuredResting.highlight).toBeGreaterThan(0)
    expect(featuredHovered.highlight).toBeGreaterThan(featuredResting.highlight)

    expect(secondaryResting.opacityScale).toBe(0.68)
    expect(secondaryResting.opacityScale).toBeLessThan(featuredResting.opacityScale)
    expect(secondaryHovered.opacityScale).toBe(1)
    expect(secondaryHovered.highlight).toBeGreaterThan(secondaryResting.highlight)
    expect(secondaryResting.bridgeScale).toBeLessThan(featuredResting.bridgeScale)
  })

  it('compõe micro-rótulos retos para #prisma e #teste cobrindo parênteses e alinhamentos left/center/right', () => {
    expect(STAGE_LABEL_FONT_SIZE_PX).toBeGreaterThan(8)
    expect(STAGE_LABEL_CAPSULE_HEIGHT_PX).toBeGreaterThan(STAGE_LABEL_FONT_SIZE_PX)
    expect(STAGE_LABEL_SECONDARY_FONT_SIZE_PX).toBe(10.5)
    expect(STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX).toBe(14)
    expect(STAGE_LABEL_HORIZONTAL_PADDING_PX).toBeGreaterThan(0)
    expect(MAX_GLYPHS_PER_LABEL).toBeGreaterThanOrEqual(32)

    const advancePx = 7.5
    for (const text of ['EMA(50)', 'RSI(14)', '30', '70', 'COMPRA', 'VENDA', 'BACKTEST', 'AGORA', 'DEMO']) {
      const composed = composeStageLabelGlyphs(text, advancePx, 'center')
      expect(composed.glyphs.length, text).toBe(text.length)
      expect(composed.capsuleCenterOffsetPx, text).toBeCloseTo(0, 5)
      expect(composed.capsuleWidthPx, text).toBeCloseTo(composed.totalWidthPx + STAGE_LABEL_HORIZONTAL_PADDING_PX * 2, 5)
      for (let index = 1; index < composed.glyphs.length; index++) {
        expect(composed.glyphs[index]!.offsetAlong).toBeGreaterThan(composed.glyphs[index - 1]!.offsetAlong)
      }
    }

    for (const text of ['• DEMO · AO VIVO', 'BTC 100.000,00 · 00:42', 'CONECTANDO BINANCE', 'COMPRA · DEMO', 'BTC/USDT']) {
      const expectedGlyphCount = text.replaceAll(' ', '').length
      const composed = composeStageLabelGlyphs(text, advancePx, 'right')
      expect(composed.glyphs.length, text).toBe(expectedGlyphCount)
      expect(composed.capsuleCenterOffsetPx, text).toBeCloseTo(-composed.totalWidthPx * 0.5, 5)
    }

    const left = composeStageLabelGlyphs('RSI(14)', advancePx, 'left')
    const right = composeStageLabelGlyphs('EMA(50)', advancePx, 'right')
    expect(left.glyphs[0]!.offsetAlong).toBeGreaterThan(0)
    expect(left.capsuleCenterOffsetPx).toBeCloseTo(left.totalWidthPx * 0.5, 5)
    expect(right.glyphs[right.glyphs.length - 1]!.offsetAlong).toBeLessThan(0)
    expect(right.capsuleCenterOffsetPx).toBeCloseTo(-right.totalWidthPx * 0.5, 5)

    const accentInk = getStageLabelInk('accent')
    const cyanInk = getStageLabelInk('cyan')
    const greenInk = getStageLabelInk('green')
    const redInk = getStageLabelInk('red')
    const whiteInk = getStageLabelInk('white')
    const mutedInk = getStageLabelInk('muted')
    expect(accentInk[1]).toBeGreaterThan(0.85)
    expect(cyanInk[2]).toBeGreaterThan(cyanInk[0])
    expect(greenInk[1]).toBeGreaterThan(greenInk[0])
    // Verde e vermelho dos rótulos mantêm saturação alta para não desbotar na mistura aditiva.
    expect(greenInk[1] - greenInk[0]).toBeGreaterThan(0.55)
    expect(redInk[0] - redInk[1]).toBeGreaterThan(0.6)
    expect(Math.min(...whiteInk)).toBeGreaterThan(0.9)
    expect(mutedInk[0]).toBeLessThan(whiteInk[0])
  })
})
