// O cromo em ASCII dos três prismas do loading, com o mesmo desenho do prisma grande da cena: uma
// malha de pontos nas sombras, veios de - / | \ seguindo a borda dos reflexos, manchas de + × * no
// brilho e a borda quebrada em glifos. As regras são as de glyphCoverage (candle-fabric/shader.ts); só
// o reflexo é inventado aqui, porque a cena ainda está carregando. Sem DOM, para rodar no servidor
// (primeiro quadro, em SVG) e no worker que anima (loader-renderer.ts).

/** Quanto o cromo leva para dar a volta. */
export const CHROME_LOOP_SECONDS = 3.6

/** Quanto a luz leva para surgir dentro dos prismas, que começam apagados. */
const LIGHT_SECONDS = 1.4

/**
 * Tons do primeiro quadro (malha de pontos e contorno), cada um um traçado só: cor e espessura em
 * frações da célula. As cores são as tintas da cena.
 */
export const GLYPH_TONES = [
  { color: 'rgb(84 92 98)', width: 0.25, dash: '0 1' },
  { color: 'rgb(150 160 174)', width: 0.17, dash: undefined },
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

/** Luz dos reflexos (0..1) desde o primeiro quadro: parte e chega sem salto. */
export function getLoaderLight(time: number) {
  const ratio = clamp(time / LIGHT_SECONDS)
  return ratio * ratio * ratio * (ratio * (ratio * 6 - 15) + 10)
}

/**
 * Brilho do metal num instante, por ponto da peça (altura 1, centro em 0): veios entre as bolhas, um
 * redemoinho no miolo de algumas e uma mancha acesa que passeia pela base. O tempo, em radianos, só
 * entra em senos: o cromo escorre sem emenda. Com `light` 0 sobra só o fundo, igual na peça inteira.
 */
export function createChromeField(time: number, light = 1): (x: number, y: number) => number {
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
    const veinOffset = (second - nearest) / 0.075
    const vein = veinOffset > 3 ? 0 : (0.27 + 0.06 * Math.sin(7 * x + 5 * y + time)) * Math.exp(-veinOffset * veinOffset)
    // O redemoinho some antes da fronteira da bolha, onde ela dá lugar à vizinha.
    const eddyOffset = (nearest - 0.045) / 0.028
    const eddy = nearestIndex % 2 && Math.abs(eddyOffset) < 3 ? 0.3 * Math.exp(-eddyOffset * eddyOffset) * smoothstep(0, 0.06, second - nearest) : 0
    const patchX = warpedX + patchShiftX
    const patchY = (warpedY + patchShiftY) * 1.2
    const patch = 0.43 * Math.exp(-(patchX * patchX + patchY * patchY) / (0.23 * 0.23))
    // Soma em quadratura: onde dois reflexos se encontram, um se funde no outro sem quina.
    return 0.1 + light * Math.sqrt(vein * vein + eddy * eddy + patch * patch)
  }
}

export interface PieceCell {
  /** Linha a partir da ponta de cima e coluna a partir do eixo da peça. */
  row: number
  column: number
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
      // Distância até o lado inclinado, em células: não depende da altura da peça.
      const sideDistance = (row + 0.5 - Math.abs(column) * SQRT3) / 2
      if (sideDistance < 0.42) continue
      if (sideDistance >= 1.25) {
        cells.push({ row, column, x, y, floor: 0, bevelAngle: null })
        continue
      }
      const noise = getCellNoise(column, row)
      cells.push({
        row,
        column,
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

/** Brilho mínimo da célula com esta luz: no escuro, o contorno fica todo no traço mais fino. */
export const getCellFloor = (floor: number, light: number) => Math.min(floor, 0.33) + Math.max(0, floor - 0.33) * light

/**
 * Forma do glifo, de 0 a 3: ponto, traço, + e *. Os limites são os do shader da cena; em volta deles o
 * valor quebrado diz quanto da forma seguinte já apareceu.
 */
export function getGlyphStage(energy: number) {
  return smoothstep(GLYPH_DOT_LIMIT - 0.07, GLYPH_DOT_LIMIT + 0.07, energy) + smoothstep(0.72, 0.84, energy) + smoothstep(0.85, 0.95, energy)
}

/** Direção do traço num ponto: ao longo da borda do reflexo. */
export function getFlowAngle(field: (x: number, y: number) => number, x: number, y: number, step: number) {
  const slopeX = field(x + step, y) - field(x - step, y)
  const slopeY = field(x, y + step) - field(x, y - step)
  return Math.atan2(slopeX, -slopeY)
}

/** Linhas do primeiro quadro: sobra em qualquer tela, porque a página corta o desenho na base da peça. */
export const FIRST_FRAME_ROWS = 150

/**
 * Primeiro quadro de uma peça, para o HTML do servidor, ainda sem luz: um caminho SVG por tom de
 * GLYPH_TONES, medido em células a partir da ponta de cima. Contadas dali, as células são as mesmas em
 * qualquer altura: o servidor não sabe o tamanho da tela, e mesmo assim a malha é a que o canvas anima.
 * O caminho dos pontos é um traço por fileira, com um ponto a cada célula (`dash` do tom).
 */
export function composePieceGlyphs(rowCount = FIRST_FRAME_ROWS): string[] {
  let dots = ''
  let strokes = ''
  const round = (value: number) => Number(value.toFixed(2))
  let run: { row: number; from: number; to: number } | undefined
  const closeRun = () => {
    if (run) dots += `M${run.from} ${run.row + 0.5}h${run.to - run.from}.01`
    run = undefined
  }
  for (const { row, column, floor, bevelAngle } of getPieceCells(rowCount)) {
    if (bevelAngle === null || getGlyphEnergy(getCellFloor(floor, 0)) < GLYPH_DOT_LIMIT) {
      if (run?.row === row && run.to === column - 1) run.to = column
      else {
        closeRun()
        run = { row, from: column, to: column }
      }
      continue
    }
    const angle = Math.round(bevelAngle / (Math.PI / 4)) * Math.PI / 4
    const halfX = Math.cos(angle) * 0.36
    const halfY = Math.sin(angle) * 0.36
    strokes += `M${round(column - halfX)} ${round(row + 0.5 - halfY)}l${round(halfX * 2)} ${round(halfY * 2)}`
  }
  closeRun()
  return [dots, strokes]
}
