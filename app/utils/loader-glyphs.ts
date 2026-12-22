// O cromo em ASCII dos três prismas do loading, com o mesmo desenho do prisma grande da cena: uma
// malha de pontos nas sombras, veios de - / | \ seguindo a borda dos reflexos, manchas de + × * no
// brilho e a borda quebrada em glifos. As regras são as de glyphCoverage (candle-fabric/shader.ts); só
// o reflexo é inventado aqui, porque a cena ainda está carregando. Sem DOM, para rodar no servidor
// (primeiro quadro, em SVG) e no worker que anima (loader-renderer.ts).

/** Quanto o cromo leva para dar a volta. */
export const CHROME_LOOP_SECONDS = 3.6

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
 * Brilho do metal num instante, por ponto da peça (altura 1, centro em 0): veios entre as bolhas, um
 * redemoinho no miolo de algumas e uma mancha acesa que passeia pela base. O tempo, em radianos, só
 * entra em senos: o cromo escorre sem emenda.
 */
export function createChromeField(time: number): (x: number, y: number) => number {
  const centers = BUBBLES.map(([x, y, radius, phase]) => [x + radius * Math.cos(time + phase), y + radius * Math.sin(time + phase)] as const)
  const patchShiftX = 0.36 * Math.cos(time)
  const patchShiftY = 0.05 * Math.sin(time) - 0.27
  return (x, y) => {
    const warpedX = x + 0.035 * Math.sin(11 * y + time)
    const warpedY = y + 0.035 * Math.sin(10 * x - time)
    let nearest = Infinity
    let second = Infinity
    let nearestIndex = 0
    for (let index = 0; index < centers.length; index++) {
      const offsetX = warpedX - centers[index]![0]
      const offsetY = warpedY - centers[index]![1]
      const distance = Math.sqrt(offsetX * offsetX + offsetY * offsetY)
      if (distance < nearest) {
        second = nearest
        nearest = distance
        nearestIndex = index
      }
      else if (distance < second) second = distance
    }
    const veinOffset = (second - nearest) / 0.06
    const vein = veinOffset > 3 ? 0 : (0.29 + 0.08 * Math.sin(7 * x + 5 * y + time)) * Math.exp(-veinOffset * veinOffset)
    const eddyOffset = (nearest - 0.045) / 0.028
    const eddy = nearestIndex % 2 && Math.abs(eddyOffset) < 3 ? 0.34 * Math.exp(-eddyOffset * eddyOffset) : 0
    const patchX = warpedX + patchShiftX
    const patchY = (warpedY + patchShiftY) * 1.2
    const patchReach = (patchX * patchX + patchY * patchY) / (0.13 * 0.13)
    const patch = patchReach > 2 ? 0 : 0.95 * Math.exp(-patchReach * patchReach)
    return 0.1 + Math.max(vein, eddy, patch)
  }
}

export interface PieceCell {
  row: number
  /** Centro da célula, com a peça de altura 1 e o centro dela em 0 (y para baixo). */
  x: number
  y: number
  /** Brilho mínimo da célula: o chanfro pega luz aos pedaços, quase tudo traço solto. */
  floor: number
  /** Direção fixa do traço do chanfro, em radianos; null no miolo, onde ele segue o reflexo. */
  bevelAngle: number | null
}

/** Células de uma peça com esta altura em células (pode ser quebrada), de cima para baixo. */
export function getPieceCells(rowCount: number): PieceCell[] {
  const cells: PieceCell[] = []
  const columnCount = Math.ceil(rowCount / SQRT3)
  for (let row = 0; row + 0.5 < rowCount; row++) {
    const y = -2 / 3 + (row + 0.5) / rowCount
    for (let column = -columnCount; column <= columnCount; column++) {
      const x = column / rowCount
      // Distância até o lado inclinado, em células.
      const sideDistance = ((y + 2 / 3) / SQRT3 - Math.abs(x)) * SQRT3 / 2 * rowCount
      if (sideDistance < 0.42) continue
      if (sideDistance >= 1.25) {
        cells.push({ row, x, y, floor: 0, bevelAngle: null })
        continue
      }
      const noise = getCellNoise(column, row)
      cells.push({
        row,
        x,
        y,
        floor: noise > 0.8 ? 0.45 + (noise - 0.8) : noise > 0.25 ? 0.33 : 0.1,
        bevelAngle: noise * 10 % 1 > 0.5 ? Math.atan2(SQRT3 * Math.sign(x || 1), 1) : Math.floor(noise * 40) * Math.PI / 4,
      })
    }
  }
  return cells
}

/** Energia do glifo, como no shader da cena: até GLYPH_DOT_LIMIT é ponto; dali para cima, traço, + e *. */
export const getGlyphEnergy = (brightness: number) => smoothstep(0.04, 0.62, brightness)
export const GLYPH_DOT_LIMIT = 0.42

/** Direção do traço num ponto: ao longo da borda do reflexo. */
export function getFlowAngle(field: (x: number, y: number) => number, x: number, y: number, step: number) {
  const slopeX = field(x + step, y) - field(x - step, y)
  const slopeY = field(x, y + step) - field(x, y - step)
  return Math.atan2(slopeX, -slopeY)
}

/**
 * Primeiro quadro de uma peça, para o HTML do servidor: um caminho SVG por tom de GLYPH_TONES, num
 * triângulo de altura 100 com o centro em 0.
 */
export function composePieceGlyphs(rowCount: number): string[] {
  const cell = 100 / rowCount
  const field = createChromeField(0)
  const paths = GLYPH_TONES.map(() => '')
  const round = (value: number) => Number(value.toFixed(1))
  const addStroke = (tone: number, x: number, y: number, angle: number, half: number) => {
    const halfX = Math.cos(angle) * half * cell
    const halfY = Math.sin(angle) * half * cell
    paths[tone] += `M${round(x - halfX)} ${round(y - halfY)}l${round(halfX * 2)} ${round(halfY * 2)}`
  }
  for (const { x, y, floor, bevelAngle } of getPieceCells(rowCount)) {
    const energy = getGlyphEnergy(Math.max(field(x, y), floor))
    if (energy < GLYPH_DOT_LIMIT) {
      paths[energy < 0.1 ? 0 : 1] += `M${round(x * 100)} ${round(y * 100)}h.1`
      continue
    }
    const flow = bevelAngle ?? getFlowAngle(field, x, y, 0.6 / rowCount)
    const angle = Math.round(flow / (Math.PI / 4)) * Math.PI / 4
    const tone = energy > 0.78 ? 4 : energy > 0.6 ? 3 : 2
    addStroke(tone, x * 100, y * 100, angle, 0.36)
    if (energy > 0.78) addStroke(tone, x * 100, y * 100, angle + Math.PI / 2, 0.36)
    if (energy > 0.92) addStroke(tone, x * 100, y * 100, angle + Math.PI / 4, 0.3)
  }
  return paths
}
