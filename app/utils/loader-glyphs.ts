// O cromo em ASCII dos três prismas do loading, com o mesmo desenho do prisma grande da cena: uma
// malha de pontos nas sombras, veios de - / | \ seguindo a borda dos reflexos, manchas de + × * no
// brilho e a borda quebrada em glifos. As regras são as de glyphCoverage (candle-fabric/shader.ts); só
// o reflexo é inventado aqui, porque a cena ainda está carregando. Sem DOM, para rodar no servidor
// (primeiro quadro, em SVG) e no navegador (os outros, em canvas).

/** Quadros do cromo escorrendo; o último emenda no primeiro. */
export const GLYPH_FRAME_COUNT = 40
export const GLYPH_FRAME_MS = 75

/** Cada tom é um traçado só: cor e espessura em frações da célula. As cores são as tintas da cena. */
export const GLYPH_TONES = [
  { color: 'rgb(84 92 98)', width: 0.34 },
  { color: 'rgb(112 122 130)', width: 0.4 },
  { color: 'rgb(150 160 174)', width: 0.17 },
  { color: 'rgb(192 204 208)', width: 0.18 },
  { color: 'rgb(238 246 228)', width: 0.19 },
] as const

const SQRT3 = Math.sqrt(3)
const clamp = (value: number) => Math.min(1, Math.max(0, value))
const smoothstep = (from: number, to: number, value: number) => {
  const ratio = clamp((value - from) / (to - from))
  return ratio * ratio * (3 - 2 * ratio)
}

/** Sorteio fixo por célula: o servidor e o navegador desenham os mesmos glifos. */
function getCellNoise(column: number, row: number) {
  const value = Math.sin(column * 127.1 + row * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Bolhas do cromo: centro, raio da volta que cada uma dá e fase. Onde duas se encostam nasce um veio. */
const BUBBLES = [
  [-0.02, -0.42, 0.07, 0.4], [-0.16, -0.06, 0.09, 2.1], [0.15, -0.13, 0.08, 4.4], [-0.34, 0.2, 0.08, 5.5],
  [0.03, 0.16, 0.1, 1.2], [0.36, 0.22, 0.09, 3.3],
] as const

/**
 * Brilho do metal num ponto da peça (altura 1, centro em 0): veios entre as bolhas, um redemoinho no
 * miolo de algumas e uma mancha acesa que passeia pela base. O tempo só entra em senos, em voltas inteiras.
 */
function getChromeBrightness(x: number, y: number, time: number) {
  const warpedX = x + 0.035 * Math.sin(11 * y + time)
  const warpedY = y + 0.035 * Math.sin(10 * x - time)
  let nearest = Infinity
  let second = Infinity
  let nearestIndex = 0
  BUBBLES.forEach(([centerX, centerY, radius, phase], index) => {
    const distance = Math.hypot(warpedX - centerX - radius * Math.cos(time + phase), warpedY - centerY - radius * Math.sin(time + phase))
    if (distance < nearest) {
      second = nearest
      nearest = distance
      nearestIndex = index
    }
    else if (distance < second) second = distance
  })
  const vein = (0.29 + 0.08 * Math.sin(7 * x + 5 * y + time)) * Math.exp(-(((second - nearest) / 0.06) ** 2))
  const eddy = nearestIndex % 2 ? 0.34 * Math.exp(-(((nearest - 0.045) / 0.028) ** 2)) : 0
  const patchX = warpedX + 0.36 * Math.cos(time)
  const patchY = warpedY - 0.27 + 0.05 * Math.sin(time)
  const patch = 0.95 * Math.exp(-((Math.hypot(patchX, patchY * 1.2) / 0.13) ** 4))
  return 0.1 + Math.max(vein, eddy, patch)
}

/**
 * Glifos de uma peça num quadro: um caminho SVG por tom de GLYPH_TONES, num triângulo de altura 100
 * com o centro em 0.
 */
export function composePieceGlyphs(rowCount: number, frame = 0): string[] {
  const time = (frame % GLYPH_FRAME_COUNT) / GLYPH_FRAME_COUNT * 2 * Math.PI
  const cell = 100 / rowCount
  const paths = GLYPH_TONES.map(() => '')
  const round = (value: number) => Number(value.toFixed(1))
  const addStroke = (tone: number, x: number, y: number, angle: number, half: number) => {
    const halfX = Math.cos(angle) * half * cell
    const halfY = Math.sin(angle) * half * cell
    paths[tone] += `M${round(x - halfX)} ${round(y - halfY)}l${round(halfX * 2)} ${round(halfY * 2)}`
  }
  const columnCount = Math.ceil(rowCount / SQRT3)
  for (let row = 0; row < rowCount; row++) {
    const y = -200 / 3 + (row + 0.5) * cell
    for (let column = -columnCount; column <= columnCount; column++) {
      const x = column * cell
      // Distância até o lado inclinado, em células.
      const sideDistance = ((y + 200 / 3) / SQRT3 - Math.abs(x)) * SQRT3 / 2 / cell
      if (sideDistance < 0.42) continue
      const noise = getCellNoise(column, row)
      let brightness = getChromeBrightness(x / 100, y / 100, time)
      // O chanfro pega luz aos pedaços: quase tudo traço solto, e um ou outro + e *.
      const isBevel = sideDistance < 1.25
      if (isBevel) brightness = Math.max(brightness, noise > 0.8 ? 0.45 + (noise - 0.8) : noise > 0.25 ? 0.33 : 0.1)
      const energy = smoothstep(0.04, 0.62, brightness)
      if (energy < 0.42) {
        paths[energy < 0.1 ? 0 : 1] += `M${round(x)} ${round(y)}h.1`
        continue
      }
      // O traço corre ao longo da borda do reflexo; no chanfro, ao longo do lado ou solto.
      const step = 0.6 / rowCount
      const slopeX = getChromeBrightness(x / 100 + step, y / 100, time) - getChromeBrightness(x / 100 - step, y / 100, time)
      const slopeY = getChromeBrightness(x / 100, y / 100 + step, time) - getChromeBrightness(x / 100, y / 100 - step, time)
      const flow = isBevel ? (noise * 10 % 1 > 0.5 ? Math.atan2(SQRT3 * Math.sign(x || 1), 1) : Math.floor(noise * 40) * Math.PI / 4) : Math.atan2(slopeX, -slopeY)
      const angle = Math.round(flow / (Math.PI / 4)) * Math.PI / 4
      const tone = energy > 0.78 ? 4 : energy > 0.6 ? 3 : 2
      addStroke(tone, x, y, angle, 0.36)
      if (energy > 0.78) addStroke(tone, x, y, angle + Math.PI / 2, 0.36)
      if (energy > 0.92 && (!isBevel || noise > 0.9)) addStroke(tone, x, y, angle + Math.PI / 4, 0.3)
    }
  }
  return paths
}

/** Linhas de glifos para uma peça com esta altura em px: célula pequena o bastante para o detalhe do prisma grande. */
export function getGlyphRowCount(pieceHeight: number): number {
  return Math.round(Math.min(56, Math.max(16, pieceHeight / 5.5)))
}
