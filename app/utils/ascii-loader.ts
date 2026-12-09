// Loading da abertura da landing, sempre em ASCII. Duas metades que precisam bater:
// - o círculo de pontos girando é HTML e CSS que vem pronto do servidor (AsciiSpinner.vue). O
//   navegador o anima sozinho, sem depender do JavaScript, que fica preso baixando e montando o 3D;
// - quando a cena fica pronta, o círculo dá uma última volta: cada ponto, quando a cabeça do giro
//   passa por ele, apaga e solta ali mesmo os glifos do próprio prisma em ASCII da cena (shader
//   ASCII_PARTICLE_VERTEX), que voam em espiral até a sua casa na face, chegando já com os reflexos
//   e traços do cromo. O círculo fica dentro da face (no círculo inscrito do triângulo), para o
//   glifo nascer exatamente sobre o ponto que se via.
// Aqui ficam as contas que os dois lados usam iguais. Sem DOM nem three.js, para rodar no Vitest.
import { PRISM_DEPTH, PRISM_HEIGHT, INTRO_CAMERA_POSE, MAX_FOV, REFERENCE_ASPECT } from './prism-scene/model'

export const LOADER_DOT_COUNT = 12
/** Uma volta por segundo, como um spinner comum: a cabeça pula de ponto em ponto. */
export const LOADER_TURN_SECONDS = 1
/** O loading gira pelo menos isto antes de virar prisma, mesmo com a cena pronta antes. */
export const LOADER_MIN_SPIN_MS = 1000
/** Duração da transformação inteira do círculo no prisma. */
export const LOADER_ASSEMBLE_SECONDS = 2.4
/**
 * Tempos da transformação, em frações dela (o shader lê estes valores):
 * - release: a última volta do círculo. Cada ponto solta os seus glifos quando a cabeça chega nele;
 *   o último ponto solta perto do fim dela (getDotReleaseProgress);
 * - dentro do que um ponto solta, o contorno do triângulo sai primeiro (sorteio de até edgeJitter) e o
 *   miolo sai depois de fillLag, de dentro para fora ao longo de fillSpread (mais um sorteio de até fillJitter);
 * - cada glifo voa por flight e, ao pousar, brilha por flash;
 * - dotFade: quanto o ponto do círculo leva para apagar depois de soltar os glifos.
 * O último glifo do miolo termina o brilho até o fim (1).
 * swirlDots: quantos pontos do círculo atrás da casa o glifo do miolo sai (o do contorno sai do dobro).
 */
export const ASSEMBLE_TIMING = {
  release: LOADER_TURN_SECONDS / LOADER_ASSEMBLE_SECONDS,
  edgeJitter: 0.03,
  fillLag: 0.03,
  fillSpread: 0.1,
  fillJitter: 0.04,
  flight: 0.36,
  flash: 0.07,
  dotFade: 0.03,
  swirlDots: 2,
} as const
/**
 * O voo começa enquanto o 3D ainda termina de montar e o navegador perde quadros. Cada quadro
 * avança o voo no máximo isto, para um quadro atrasado não pular a transformação inteira.
 */
export const LOADER_MAX_FRAME_STEP_MS = 1000 / 30
/**
 * Raio do círculo em fração da altura do triângulo da abertura. Com o disco do ponto maior, cabe no
 * círculo inscrito do triângulo (raio de 1/3 da altura) de um notebook para cima. No celular o
 * triângulo é menor que o próprio loading: ali o glifo é puxado para dentro da face no voo.
 */
export const LOADER_RADIUS_RATIO = 0.22
/**
 * Quanto o centro do círculo fica abaixo do meio da tela, em fração da altura do triângulo: a câmera
 * da abertura centraliza o triângulo pela altura (meio da tela a meia altura), e o centro do círculo
 * inscrito fica 1/6 da altura abaixo disso.
 */
export const LOADER_CENTER_DROP_RATIO = 1 / 6
/** Lado da célula dos glifos do círculo em CSS (a cena usa de 7 a 10 px). */
export const LOADER_CELL_PX = 8

export type SpinnerDotSize = 'large' | 'medium' | 'small'
/** Raio de cada tamanho de ponto em células (o shader usa os mesmos). */
export const SPINNER_DOT_RADIUS_CELLS: Record<SpinnerDotSize, number> = { large: 2.24, medium: 1.42, small: 0.5 }

/** Peso do ponto: 1 na cabeça, caindo pela cauda em 12 degraus. */
export function getDotWeight(stepsBehind: number): number {
  const behind = ((Math.floor(stepsBehind) % LOADER_DOT_COUNT) + LOADER_DOT_COUNT) % LOADER_DOT_COUNT
  return (1 - behind / LOADER_DOT_COUNT) ** 1.6
}

export function getDotSize(weight: number): SpinnerDotSize {
  return weight > 0.6 ? 'large' : weight > 0.25 ? 'medium' : 'small'
}

/** Brilho da tinta do glifo do ponto (mesma escala do vLevel do shader). */
export function getDotLevel(weight: number): number {
  return 0.35 + 0.95 * weight
}

export interface SpinnerGlyph { column: number; row: number; glyph: '.' | '+'; size: number }

/** Glifos de um ponto do círculo: um disco de células com `+` no centro do maior. */
export function composeSpinnerCluster(size: SpinnerDotSize): SpinnerGlyph[] {
  const radius = SPINNER_DOT_RADIUS_CELLS[size]
  const reach = Math.floor(radius)
  const weight = size === 'large' ? 1 : size === 'medium' ? 0.45 : 0.15
  const glyphs: SpinnerGlyph[] = []
  for (let row = -reach; row <= reach; row++) {
    for (let column = -reach; column <= reach; column++) {
      if (column * column + row * row > radius * radius) continue
      const isCore = size === 'large' && column === 0 && row === 0
      glyphs.push({ column, row, glyph: isCore ? '+' : '.', size: 0.2 + 0.6 * weight })
    }
  }
  return glyphs
}

/**
 * Altura do triângulo da abertura em px CSS como expressão CSS (lvh e vw), para o círculo ser
 * posicionado pelo servidor sem saber o tamanho da tela. Igual à projeção da câmera da abertura:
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
  return `max(${percent(ratios.cappedHeight)}lvh, min(${percent(ratios.landscapeHeight)}lvh, ${percent(ratios.portraitWidth)}vw))`
}

/** A mesma altura calculada para uma tela, para testar e para o shader. */
export function getIntroTriangleHeight(width: number, height: number): number {
  const ratios = getIntroTriangleHeightRatios()
  return Math.max(ratios.cappedHeight * height, Math.min(ratios.landscapeHeight * height, ratios.portraitWidth * width))
}

/** Posição da cabeça do spinner, em pontos, após `elapsedSeconds` da animação CSS. */
export function getSpinnerHead(elapsedSeconds: number): number {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  return (elapsed / LOADER_TURN_SECONDS) * LOADER_DOT_COUNT
}

/**
 * Quadros-chave CSS de um tamanho de ponto ao longo de uma volta: em cada degrau o ponto mostra
 * só a camada do seu tamanho, com a opacidade do seu brilho (relativa à cabeça).
 */
export function composeSpinnerKeyframes(size: SpinnerDotSize): string {
  const stops: string[] = []
  for (let behind = 0; behind < LOADER_DOT_COUNT; behind++) {
    const weight = getDotWeight(behind)
    const opacity = getDotSize(weight) === size ? getDotLevel(weight) / getDotLevel(1) : 0
    stops.push(`${(behind / LOADER_DOT_COUNT * 100).toFixed(3)}% { opacity: ${opacity.toFixed(3)} }`)
  }
  const lastWeight = getDotWeight(LOADER_DOT_COUNT - 1)
  const lastOpacity = getDotSize(lastWeight) === size ? getDotLevel(lastWeight) / getDotLevel(1) : 0
  stops.push(`100% { opacity: ${lastOpacity.toFixed(3)} }`)
  return stops.join(' ')
}

/** Tempo do voo depois de um quadro de deltaMs, com o passo limitado a LOADER_MAX_FRAME_STEP_MS. */
export function getNextAssembleElapsedMs(elapsedMs: number, deltaMs: number) {
  return elapsedMs + Math.min(Math.max(deltaMs, 0), LOADER_MAX_FRAME_STEP_MS)
}

/**
 * Em que fração da transformação o ponto `dotIndex` solta os seus glifos: quando a cabeça do giro,
 * que estava em `startHead` (em pontos) no começo dela, chega nele. A cabeça do momento solta já.
 * A mesma conta está no shader (getDotRelease).
 */
export function getDotReleaseProgress(dotIndex: number, startHead: number): number {
  const head = Number.isFinite(startHead) ? startHead : 0
  const headDot = Math.floor(head)
  const stepsAhead = (((dotIndex - headDot) % LOADER_DOT_COUNT) + LOADER_DOT_COUNT) % LOADER_DOT_COUNT
  return Math.max(0, stepsAhead - (head - headDot)) / LOADER_DOT_COUNT * ASSEMBLE_TIMING.release
}

/** Opacidade do ponto `dotIndex` do círculo durante a transformação: apaga logo que solta os glifos. */
export function getDotOpacityDuringAssemble(dotIndex: number, startHead: number, assemble: number): number {
  const sinceRelease = assemble - getDotReleaseProgress(dotIndex, startHead)
  return Math.min(1, Math.max(0, 1 - sinceRelease / ASSEMBLE_TIMING.dotFade))
}
