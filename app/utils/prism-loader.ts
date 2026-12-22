// Loading da abertura da landing: três prismas pequenos que se encaixam e viram o prisma grande.
// - carregando, eles flutuam afastados do centro, com o cromo líquido escorrendo dentro, quadro a
//   quadro. Enquanto um shader compila, há navegador (o Firefox) que não pinta quadro nenhum: um giro
//   liso apareceria travado, e um passo marcado e devagar, não;
// - com a cena compilada e já desenhando sem atraso (createWarmup), eles voam e se encaixam, cada um
//   numa ponta. O vão que sobra no meio, um triângulo de cabeça para baixo, acende num clarão, e o
//   cromo em ASCII da cena se espalha dele até as pontas (ASCII_PARTICLE_VERTEX), por baixo das peças.
// As peças são HTML e SVG prontos do servidor (PrismLoader.vue). Aqui ficam as contas, sem DOM nem
// three.js, para rodar no Vitest.
import { PRISM_BEVEL, PRISM_DEPTH, PRISM_HEIGHT, INTRO_CAMERA_POSE, MAX_FOV, REFERENCE_ASPECT } from './prism-scene/model'

/** Os três prismas ficam à vista pelo menos isto antes de voar, mesmo com a cena pronta antes. */
export const LOADER_MIN_HOLD_MS = 600
/** Voo de cada peça, do recuo ao encaixe, e o atraso de uma para a outra. */
export const LOADER_FLIGHT_MS = 680
export const LOADER_STAGGER_MS = 60
/** Do clarão até o cromo começar a se espalhar. */
export const LOADER_FLASH_MS = 110
/** Quanto o cromo leva do vão do meio até as pontas. */
export const LOADER_FILL_SECONDS = 0.75
/**
 * Tempos do cromo, em frações de LOADER_FILL_SECONDS (o shader lê estes valores): a frente da onda
 * chega às pontas em `spread`, e cada glifo acende em `fade`.
 */
export const LOADER_FILL_TIMING = { spread: 0.7, fade: 0.3 } as const
/**
 * Cada quadro avança a onda no máximo isto, para um quadro atrasado não pular a transformação.
 */
export const LOADER_MAX_FRAME_STEP_MS = 1000 / 30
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

/** Direção de cada peça a partir do centro, em voltas a partir do topo: ponta de cima, esquerda e direita. */
export const LOADER_PIECES = [0, -1 / 3, 1 / 3] as const
/** Distância do centro da peça encaixada ao centro do prisma, em alturas do prisma. */
const SETTLED_REACH = 1 / 3
/** Distância enquanto carrega. */
const HOLD_REACH = 0.47
/** Parte do voo gasta no recuo, e quanto a peça recua. */
const WIND_UP = { length: 0.2, reach: 0.045, turn: 0.02 } as const
/** Curva do voo, em voltas: o caminho sai da reta e volta a ela. */
const FLIGHT_SWIRL = 0.07
/** Em que parte do avanço a peça termina de girar: antes de encostar. */
const TURN_END = 0.78

/**
 * Posição do centro da peça (em alturas do prisma, a partir do centro dele, y para baixo) e giro dela
 * (em voltas) no instante `progress` do voo. Recua, acelera em curva girando um terço de volta (o
 * triângulo fica igual) e bate no encaixe.
 */
export function getPiecePose(index: number, progress: number): { x: number; y: number; turn: number } {
  const direction = LOADER_PIECES[index]!
  let reach: number
  let turn: number
  let swirl = 0
  if (progress < WIND_UP.length) {
    const pull = 1 - (1 - progress / WIND_UP.length) ** 2
    reach = HOLD_REACH + WIND_UP.reach * pull
    turn = -1 / 3 - WIND_UP.turn * pull
  }
  else {
    const advance = Math.min(1, (progress - WIND_UP.length) / (1 - WIND_UP.length))
    const start = HOLD_REACH + WIND_UP.reach
    reach = start + (SETTLED_REACH - start) * advance ** 2.6
    const spin = Math.min(1, advance / TURN_END)
    turn = (-1 / 3 - WIND_UP.turn) * (1 - spin * spin * (3 - 2 * spin))
    swirl = FLIGHT_SWIRL * Math.sin(Math.PI * advance)
  }
  const angle = (direction + swirl) * 2 * Math.PI
  return { x: Math.sin(angle) * reach, y: -Math.cos(angle) * reach, turn }
}

/** O transform da peça; 1em é a altura do prisma formado (PrismLoader.vue). */
export function composePieceTransform({ x, y, turn }: { x: number; y: number; turn: number }): string {
  const round = (value: number) => String(Number(value.toFixed(5)) + 0)
  return `translate(${round(x)}em, ${round(y)}em) rotate(${round(turn)}turn)`
}

/** Quadros do voo da peça, já com a aceleração dentro: a animação corre linear entre eles. */
export function composePieceFrames(index: number): { transform: string }[] {
  const frameCount = 32
  return Array.from({ length: frameCount + 1 }, (_, frame) => ({ transform: composePieceTransform(getPiecePose(index, frame / frameCount)) }))
}

/** Sorteio fixo por célula: o servidor e o navegador desenham os mesmos traços. */
function getCellNoise(column: number, row: number) {
  const value = Math.sin(column * 127.1 + row * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Quadros do metal líquido dentro das peças; o último emenda no primeiro. */
export const LOADER_GLYPH_FRAME_COUNT = 16

/**
 * Traços ASCII de uma peça, como o cromo líquido da cena: pontos nas sombras e / | \ - nos reflexos,
 * que escorrem de um quadro para o outro. Devolve um caminho SVG por tom, do mais escuro ao mais
 * claro, num triângulo de altura 100 com o centro em 0.
 */
export function composePieceGlyphs(rowCount: number, frame = 0): string[] {
  const time = frame / LOADER_GLYPH_FRAME_COUNT * 2 * Math.PI
  const cell = 100 / rowCount
  const paths = ['', '', '']
  const round = (value: number) => Number(value.toFixed(1))
  const columnCount = Math.ceil(rowCount / Math.sqrt(3))
  for (let row = 0; row < rowCount; row++) {
    const y = -200 / 3 + (row + 0.5) * cell
    for (let column = -columnCount; column <= columnCount; column++) {
      const x = column * cell
      // Folga até a borda, para o traço não encostar no contorno.
      if (Math.abs(x) > (y + 200 / 3) / Math.sqrt(3) - cell * 0.95 || y > 100 / 3 - cell * 0.6) continue
      // As faixas descem e se deformam: o tempo só entra dentro de senos, em voltas inteiras.
      const warp = Math.sin(y * 0.06 + x * 0.03 + time) * 1.1 + Math.sin(x * 0.07 - y * 0.04 - time) * 0.7
      const phase = x * 0.05 + y * 0.08 + warp - time
      const shine = 0.5 + 0.5 * Math.sin(phase) + (getCellNoise(column, row) - 0.5) * 0.2
      const level = shine < 0.35 ? 0 : shine < 0.74 ? 1 : 2
      if (level === 0) {
        paths[0] += `M${round(x)} ${round(y)}h.1`
        continue
      }
      const angle = Math.round((Math.cos(phase + warp) + 1) * 2) / 4 * Math.PI
      const halfX = Math.cos(angle) * cell * 0.32
      const halfY = Math.sin(angle) * cell * 0.32
      paths[level] += `M${round(x - halfX)} ${round(y - halfY)}l${round(halfX * 2)} ${round(halfY * 2)}`
    }
  }
  return paths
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

/** Tempo da onda depois de um quadro de deltaMs, com o passo limitado a LOADER_MAX_FRAME_STEP_MS. */
export function getNextAssembleElapsedMs(elapsedMs: number, deltaMs: number) {
  return elapsedMs + Math.min(Math.max(deltaMs, 0), LOADER_MAX_FRAME_STEP_MS)
}

/** Opacidade das peças enquanto o cromo se espalha por baixo delas: somem depois de a onda passar. */
export function getLoaderOpacity(assemble: number): number {
  const progress = Math.min(1, Math.max(0, (assemble - 0.25) / 0.6))
  return 1 - progress * progress * (3 - 2 * progress)
}

/** Um quadro acima disto conta como atraso. */
const WARMUP_SLOW_FRAME_MS = 45
/** Trecho sem atraso que mostra que os shaders acabaram: um quadro bom sozinho pode cair entre dois deles. */
const WARMUP_CALM_MS = 110
const WARMUP_CALM_FRAMES = 4
/** Num aparelho lento demais para isso, a abertura segue assim mesmo. */
const WARMUP_LIMIT_MS = 2500

/**
 * Aquecimento da cena, desenhada escondida logo depois de compilar: a função recebe a hora de cada
 * quadro e devolve true quando já dá para começar a mexer na tela sem travar.
 */
export function createWarmup(): (now: number) => boolean {
  let startTime: number | undefined
  let previousTime = 0
  let calmStartTime = 0
  let calmFrameCount = 0
  return (now) => {
    if (startTime === undefined) {
      startTime = previousTime = calmStartTime = now
      return false
    }
    if (now - previousTime > WARMUP_SLOW_FRAME_MS) {
      calmStartTime = now
      calmFrameCount = 0
    }
    else {
      calmFrameCount++
    }
    previousTime = now
    return (calmFrameCount >= WARMUP_CALM_FRAMES && now - calmStartTime >= WARMUP_CALM_MS) || now - startTime >= WARMUP_LIMIT_MS
  }
}
