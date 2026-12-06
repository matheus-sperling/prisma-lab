import { describe, expect, it } from 'vitest'
import { PRISM_ASCII_RAMP, composePrismAscii } from '../app/utils/prism-ascii'

describe('prisma em ASCII da abertura', () => {
  const rows = composePrismAscii(20)

  it('tem uma linha por fileira, todas da largura da base', () => {
    expect(rows).toHaveLength(20)
    for (const row of rows) expect(row).toHaveLength(39)
  })

  it('é um triângulo reto: cada fileira centrada e um glifo mais larga de cada lado que a de cima', () => {
    rows.forEach((row, index) => {
      const glyphs = row.trim()
      expect(glyphs).toHaveLength(index * 2 + 1)
      expect(row.indexOf(glyphs)).toBe(19 - index)
    })
  })

  it('só usa os glifos da rampa de brilho, sem buracos dentro do triângulo', () => {
    for (const row of rows) {
      for (const glyph of row.trim()) expect(PRISM_ASCII_RAMP).toContain(glyph)
    }
  })

  it('tem faixas de reflexo: o brilho varia ao longo do vidro', () => {
    expect(new Set(rows.join('').replaceAll(' ', '')).size).toBeGreaterThan(4)
  })

  it('não quebra com tamanhos pequenos', () => {
    expect(composePrismAscii(1)).toEqual([expect.stringMatching(/^\S$/)])
    expect(composePrismAscii(0)).toEqual([])
  })
})
