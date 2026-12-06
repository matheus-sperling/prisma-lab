// Prisma em ASCII da abertura: um triângulo reto de glifos que aparece no primeiro quadro, antes da
// cena 3D baixar. Os glifos seguem as faixas de reflexo do cromo (claro, escuro, claro...) em
// diagonal, como o metal da cena e o prisma em CSS.

/** Rampa de brilho, do glifo mais apagado ao mais aceso. */
export const PRISM_ASCII_RAMP = '.:-=+*#%'

/** Faixas do cromo ao longo da diagonal (0 a 1): as mesmas paradas do degradê do prisma em CSS. */
const CHROME_BANDS = [.95, .35, .06, .85, .17, .04, .68, .24]

/** Direção das faixas: desce da esquerda para a direita, perto dos 160° do degradê em CSS. */
const BAND_DIRECTION = { x: .34, y: .94 }

function getChromeBrightness(position: number) {
  const scaled = Math.min(.9999, Math.max(0, position)) * (CHROME_BANDS.length - 1)
  const index = Math.floor(scaled)
  const amount = scaled - index
  return CHROME_BANDS[index]! + (CHROME_BANDS[index + 1]! - CHROME_BANDS[index]!) * amount
}

/**
 * Monta o triângulo em linhas de texto monoespaçado, todas da largura da base (2 × fileiras − 1),
 * com espaços dos lados. Com a altura da linha em ~1,73 vez a largura do glifo, sai equilátero.
 */
export function composePrismAscii(rowCount: number): string[] {
  const width = rowCount * 2 - 1
  const rows: string[] = []
  for (let row = 0; row < rowCount; row++) {
    const padding = rowCount - 1 - row
    let glyphs = ''
    for (let column = 0; column < row * 2 + 1; column++) {
      const x = (padding + column) / Math.max(1, width - 1)
      const y = row / Math.max(1, rowCount - 1)
      const position = (x * BAND_DIRECTION.x + y * BAND_DIRECTION.y) / (BAND_DIRECTION.x + BAND_DIRECTION.y)
      const isEdge = column === 0 || column === row * 2 || row === rowCount - 1
      // As arestas acendem um pouco mais: o contorno do vidro fica legível mesmo nas faixas escuras.
      const brightness = isEdge ? Math.max(.55, getChromeBrightness(position)) : getChromeBrightness(position)
      glyphs += PRISM_ASCII_RAMP[Math.round(brightness * (PRISM_ASCII_RAMP.length - 1))]
    }
    rows.push(' '.repeat(padding) + glyphs + ' '.repeat(padding))
  }
  return rows
}
