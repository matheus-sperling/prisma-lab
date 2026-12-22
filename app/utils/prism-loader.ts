// Loading da abertura da landing: três prismas pequenos cujos símbolos fluem e viram o prisma grande.
// - carregando, eles flutuam afastados do centro, com o cromo líquido escorrendo dentro;
// - com a cena compilada, cada ponto e traço deles voa em curva até a casa dele no prisma grande. O
//   meio fecha primeiro e as pontas por último, e em cada casa o cromo da cena acende no lugar do
//   símbolo que pousou (ASCII_PARTICLE_VERTEX).
// Quem desenha é loader-renderer.ts, num worker. Aqui ficam as contas, sem DOM nem three.js, para
// rodar no Vitest, no worker e no shader da cena.
import { PRISM_BEVEL, PRISM_DEPTH, PRISM_HEIGHT, INTRO_CAMERA_POSE, MAX_FOV, REFERENCE_ASPECT } from './prism-scene/model'
import { getPieceCells } from './loader-glyphs'

/** Os três prismas ficam à vista pelo menos isto antes de se unirem, mesmo com a cena pronta antes. */
export const LOADER_MIN_HOLD_MS = 900
/**
 * Tempos da união, em segundos (o shader da cena lê estes valores). Cada símbolo sai com um atraso de
 * até `spread`, conforme a distância da casa dele ao meio, mais um sorteio de até `jitter`; voa por
 * `flight` e, pousado, dá lugar ao cromo da cena em `fade`.
 */
export const LOADER_JOIN = { spread: 0.45, jitter: 0.1, flight: 0.95, fade: 0.5 } as const
export const LOADER_JOIN_SECONDS = LOADER_JOIN.spread + LOADER_JOIN.jitter + LOADER_JOIN.flight + LOADER_JOIN.fade
/**
 * Troca do símbolo pousado pelo cromo da cena, em partes de `fade`: a cena acende até `sceneEnd`, e o
 * símbolo, que está por cima, se apaga a partir de `symbolStart`.
 */
export const LOADER_CROSSFADE = { sceneEnd: 0.6, symbolStart: 0.25 } as const
/** Quando o primeiro símbolo pousa: antes disso a cena não tem o que desenhar. */
export const LOADER_FIRST_LANDING_SECONDS = LOADER_JOIN.jitter + LOADER_JOIN.flight
/**
 * Quanto o centro das peças fica abaixo do meio da tela, em fração da altura do triângulo: a câmera
 * da abertura centraliza o triângulo pela altura (meio da tela a meia altura), e o centro dele fica
 * 1/6 da altura abaixo disso.
 */
export const LOADER_CENTER_DROP_RATIO = 1 / 6
/**
 * O prisma visto de frente é maior que o triângulo da face: o chanfro avança PRISM_BEVEL para fora em
 * todos os lados, um pouco mais longe da câmera. As peças formam esta silhueta.
 */
export const LOADER_SILHOUETTE_SCALE = getSilhouetteScale()

function getSilhouetteScale() {
  const faceDistance = INTRO_CAMERA_POSE.position[2] - PRISM_DEPTH / 2
  return (1 + 3 * PRISM_BEVEL / PRISM_HEIGHT) * faceDistance / (faceDistance + PRISM_BEVEL)
}

/** Quantos instantes do cromo a cena calcula para a união; entre dois, o loading interpola. */
export const CHROME_FRAME_COUNT = 13

/**
 * Brilho do cromo real em cada casa do prisma grande durante a união, calculado pela cena antes dela
 * (captureChrome, em engine.ts). Com ele, cada símbolo já pousa com o desenho que a cena vai acender.
 */
export interface LoaderChrome {
  /** Buffer e célula em que foi calculado: noutro tamanho de tela, não vale. */
  width: number
  height: number
  cell: number
  /** Recorte da grade da cena em volta do prisma: a primeira coluna e a primeira linha, de baixo para cima. */
  column: number
  row: number
  columns: number
  rows: number
  /** Brilho percebido (0..255), instante por instante, linha por linha de baixo para cima. */
  levels: Uint8Array
}

/** Recorte da grade da cena em volta do prisma grande, com folga para o traço olhar as casas vizinhas. */
export function getChromeGrid({ width, height, cell, unit, centerX, centerY }: LoaderLayout) {
  const halfWidth = unit / Math.sqrt(3)
  const column = Math.max(0, Math.floor((centerX - halfWidth) / cell) - 2)
  const row = Math.max(0, Math.floor((height - centerY - unit / 3) / cell) - 2)
  return {
    column,
    row,
    columns: Math.min(Math.ceil(width / cell), Math.ceil((centerX + halfWidth) / cell) + 2) - column,
    rows: Math.min(Math.ceil(height / cell), Math.ceil((height - centerY + unit * 2 / 3) / cell) + 2) - row,
  }
}

/** Brilho do cromo real num instante da união, por ponto do buffer (y para baixo). */
export function createChromeSampler({ height, cell, column, row, columns, rows, levels }: LoaderChrome, time: number): (x: number, y: number) => number {
  const position = Math.min(1, Math.max(0, time / LOADER_JOIN_SECONDS)) * (CHROME_FRAME_COUNT - 1)
  const frame = Math.min(CHROME_FRAME_COUNT - 2, Math.floor(position))
  const blend = position - frame
  const size = columns * rows
  const getLevel = (cellX: number, cellY: number) => {
    if (cellX < 0 || cellY < 0 || cellX >= columns || cellY >= rows) return 0
    const index = frame * size + cellY * columns + cellX
    return levels[index]! * (1 - blend) + levels[index + size]! * blend
  }
  return (x, y) => getLevel(Math.floor(x / cell) - column, Math.floor((height - y) / cell) - row) / 255
}

/** Direção de cada peça a partir do centro, em voltas a partir do topo: ponta de cima, esquerda e direita. */
export const LOADER_PIECES = [0, -1 / 3, 1 / 3] as const
/**
 * Tamanho dos três na espera: grandes o bastante para o cromo ter o detalhe do prisma grande, e maiores
 * no celular em pé, onde sobra altura. `scale` é a altura em meios prismas grandes e `reach` a distância
 * do centro, em prismas grandes.
 */
export const LOADER_HOLDS = {
  regular: { scale: 1.45, reach: 0.6 },
  portrait: { scale: 2.08, reach: 0.83 },
} as const
export type LoaderHold = (typeof LOADER_HOLDS)[keyof typeof LOADER_HOLDS]

/** O prisma pronto fica abaixo do meio da tela; o conjunto afastado desce mais, para ficar no meio dela. */
const getHoldDrop = ({ scale, reach }: LoaderHold) => (reach + scale / 3) / 4 - LOADER_CENTER_DROP_RATIO / LOADER_SILHOUETTE_SCALE

export interface LoaderLayout {
  /** Buffer da cena e lado da célula dela, em px do buffer. */
  width: number
  height: number
  cell: number
  /** Altura do prisma formado e o centro dele, em px do buffer (y para baixo). */
  unit: number
  centerX: number
  centerY: number
  hold: LoaderHold
}

/** Onde tudo fica numa tela de `width` × `height` px CSS. A célula e o buffer são os da cena. */
export function composeLoaderLayout({ width, height, pixelRatio, cell }: { width: number; height: number; pixelRatio: number; cell: number }): LoaderLayout {
  const triangleHeight = getIntroTriangleHeight(width, height) * pixelRatio
  return {
    width: Math.floor(width * pixelRatio),
    height: Math.floor(height * pixelRatio),
    cell,
    unit: triangleHeight * LOADER_SILHOUETTE_SCALE,
    centerX: width * pixelRatio / 2,
    centerY: height * pixelRatio / 2 + triangleHeight * LOADER_CENTER_DROP_RATIO,
    // A mesma condição do @container de PrismLoader.vue.
    hold: width <= 640 && height > width ? LOADER_HOLDS.portrait : LOADER_HOLDS.regular,
  }
}

/** Centro de um dos três na espera, em prismas grandes, a partir do centro do prisma (y para baixo). */
export function getHoldOffset(index: number, hold: LoaderHold) {
  const angle = LOADER_PIECES[index]! * 2 * Math.PI
  return { x: Math.sin(angle) * hold.reach, y: -Math.cos(angle) * hold.reach + getHoldDrop(hold) }
}

export function getHoldCenter(index: number, { hold, unit, centerX, centerY }: LoaderLayout) {
  const offset = getHoldOffset(index, hold)
  return { x: centerX + offset.x * unit, y: centerY + offset.y * unit }
}

/** Distância até as pontas, de 0 (meio) a 1, num ponto em prismas grandes a partir do centro (y para baixo). */
function getTipReach(x: number, y: number) {
  return Math.min(1, Math.max(0, Math.max(-y, Math.abs(x) * 0.8660254 + y * 0.5) * 1.5))
}

/** Atraso de uma casa do prisma grande: o meio fecha primeiro. */
export const getJoinDelay = (x: number, y: number) => LOADER_JOIN.spread * getTipReach(x, y)

/** Avanço (0..1) de um símbolo com esse atraso: parte e chega parado. */
export function getGlyphProgress(time: number, delay: number): number {
  const ratio = Math.min(1, Math.max(0, (time - delay) / LOADER_JOIN.flight))
  return ratio * ratio * ratio * (ratio * (ratio * 6 - 15) + 10)
}

/** Quanto (0..1) o cromo da cena já tomou o lugar do símbolo numa casa com esse atraso. */
export function getRevealProgress(time: number, delay: number): number {
  return Math.min(1, Math.max(0, (time - delay - LOADER_FIRST_LANDING_SECONDS) / LOADER_JOIN.fade))
}

/** Quanto (1..0) resta do símbolo pousado com o cromo da cena nesse ponto da troca. */
export function getSymbolFade(reveal: number): number {
  const ratio = Math.min(1, Math.max(0, (reveal - LOADER_CROSSFADE.symbolStart) / (1 - LOADER_CROSSFADE.symbolStart)))
  return 1 - ratio * ratio * (3 - 2 * ratio)
}

export interface GlyphRoute {
  piece: number
  /** Célula de origem, na lista de getPieceCells. */
  source: number
  /** Casa de destino, em px do buffer. */
  toX: number
  toY: number
  /** 0: divide a origem com outro símbolo e acende no caminho. */
  startAlpha: 0 | 1
  /** 0: a casa já tem símbolo, e este se apaga ao pousar. */
  endAlpha: 0 | 1
}

/** Reparte `items` em `count` grupos seguidos de tamanho parecido. */
function getShare<T>(items: T[], index: number, count: number): T[] {
  return items.slice(Math.round(index * items.length / count), Math.round((index + 1) * items.length / count))
}

/**
 * Quem vai para onde. Cada um dos três forma a parte do prisma grande mais perto da ponta dele; dentro
 * dela, a ordem de cima para baixo e da esquerda para a direita se mantém, e a forma se estica em vez
 * de se embaralhar. Os três têm mais símbolos que o grande: os que sobram pousam junto de um vizinho.
 */
export function composeGlyphRoutes(layout: LoaderLayout): GlyphRoute[] {
  const { cell, unit, centerX, centerY, height, hold } = layout
  const targets: { x: number; y: number }[][][] = LOADER_PIECES.map(() => [])
  // A grade da cena conta as linhas de baixo para cima; aqui o y desce.
  const lastRow = Math.floor((height - centerY + unit * 2 / 3) / cell)
  for (let row = lastRow; row >= 0; row--) {
    const y = height - (row + 0.5) * cell
    const localY = (y - centerY) / unit
    if (localY < -2 / 3 || localY > 1 / 3) continue
    const halfWidth = (localY + 2 / 3) / Math.sqrt(3)
    const bands: { x: number; y: number }[][] = LOADER_PIECES.map(() => [])
    for (let column = Math.max(0, Math.floor((centerX - halfWidth * unit) / cell)); (column + 0.5) * cell <= centerX + halfWidth * unit; column++) {
      const x = (column + 0.5) * cell
      const localX = (x - centerX) / unit
      if (Math.abs(localX) > halfWidth) continue
      // A ponta mais próxima: a de cima ou a do lado.
      const piece = -localY > Math.abs(localX) * 0.8660254 + localY * 0.5 ? 0 : localX < 0 ? 1 : 2
      bands[piece]!.push({ x, y })
    }
    bands.forEach((band, piece) => { if (band.length) targets[piece]!.push(band) })
  }
  const cells = getPieceCells(unit * hold.scale / 2 / cell).map((pieceCell, source) => ({ ...pieceCell, source }))
  return targets.flatMap((bands, piece) => {
    const total = bands.reduce((sum, band) => sum + band.length, 0)
    let taken = 0
    return bands.flatMap((band) => {
      const from = Math.round(taken * cells.length / total)
      taken += band.length
      const group = cells.slice(from, Math.round(taken * cells.length / total)).sort((first, second) => first.x - second.x)
      if (!group.length) return []
      const routes: GlyphRoute[] = []
      if (group.length >= band.length) {
        band.forEach(({ x, y }, index) => getShare(group, index, band.length).forEach(({ source }, order) => {
          routes.push({ piece, source, toX: x, toY: y, startAlpha: 1, endAlpha: order ? 0 : 1 })
        }))
      }
      else {
        group.forEach(({ source }, index) => getShare(band, index, group.length).forEach(({ x, y }, order) => {
          routes.push({ piece, source, toX: x, toY: y, startAlpha: order ? 0 : 1, endAlpha: 1 })
        }))
      }
      return routes
    })
  })
}

/**
 * Altura do triângulo da abertura em px CSS como expressão CSS (lvh e cqw), para as peças serem
 * posicionadas pelo servidor sem saber o tamanho da tela. A largura é a do contêiner, e não vw, que
 * conta a barra de rolagem e deixaria as peças maiores que o prisma da cena. Igual à projeção da câmera da abertura:
 * deitada, cabe pela altura; em pé, pela largura; muito estreita, o campo de visão trava em 90°.
 */
export function getIntroTriangleHeightRatios() {
  const depth = INTRO_CAMERA_POSE.position[2] - PRISM_DEPTH / 2
  const halfHeight = Math.tan(INTRO_CAMERA_POSE.fov * Math.PI / 360)
  const toFraction = (half: number) => PRISM_HEIGHT / (2 * depth * half)
  return {
    /** Fração da altura da tela na tela deitada. */
    landscapeHeight: toFraction(halfHeight),
    /** Fração da largura da tela na tela em pé. */
    portraitWidth: toFraction(halfHeight * REFERENCE_ASPECT),
    /** Fração da altura da tela com o campo de visão travado no máximo. */
    cappedHeight: toFraction(Math.tan(MAX_FOV * Math.PI / 360)),
  }
}

export function composeIntroTriangleHeightCss(): string {
  const ratios = getIntroTriangleHeightRatios()
  const percent = (value: number) => (value * 100).toFixed(3)
  return `max(${percent(ratios.cappedHeight)}lvh, min(${percent(ratios.landscapeHeight)}lvh, ${percent(ratios.portraitWidth)}cqw))`
}

/** A mesma altura calculada para uma tela, para testar e para o shader. */
export function getIntroTriangleHeight(width: number, height: number): number {
  const ratios = getIntroTriangleHeightRatios()
  return Math.max(ratios.cappedHeight * height, Math.min(ratios.landscapeHeight * height, ratios.portraitWidth * width))
}
