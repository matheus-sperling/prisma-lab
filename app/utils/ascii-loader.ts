// Loading da abertura da landing, sempre em ASCII. Duas metades que precisam bater:
// - o loading é um anel fino de traços ASCII (- / | \) com a cabeça acesa girando e a cauda
//   apagando atrás. É HTML e CSS que vem pronto do servidor (AsciiSpinner.vue): o navegador o anima
//   sozinho, sem depender do JavaScript, que fica preso baixando e montando o 3D;
// - quando a cena fica pronta, o mesmo anel passa a ser desenhado pelos glifos do contorno do
//   próprio prisma em ASCII da cena (shader ASCII_PARTICLE_VERTEX), no mesmo raio, cabeça e giro.
//   Ele freia enquanto se estica até virar o contorno do triângulo, e o brilho da cauda se iguala.
//   Dali o miolo acende numa onda que corre da borda para o centro, já com os reflexos e traços do
//   cromo. O anel é o inscrito do triângulo: a linha só cresce para fora até encostar nas bordas.
// Aqui ficam as contas que os dois lados usam iguais. Sem DOM nem three.js, para rodar no Vitest.
import { PRISM_DEPTH, PRISM_HEIGHT, INTRO_CAMERA_POSE, MAX_FOV, REFERENCE_ASPECT } from './prism-scene/model'

/** Uma volta por segundo, como um spinner comum. */
export const LOADER_TURN_SECONDS = 1
/** O loading gira pelo menos isto antes de virar prisma, mesmo com a cena pronta antes. */
export const LOADER_MIN_SPIN_MS = 1000
/** Duração da transformação inteira do círculo no prisma. */
export const LOADER_ASSEMBLE_SECONDS = 2.6
/**
 * Tempos da transformação, em frações dela (o shader lê estes valores):
 * - ringIn: o anel em CSS dá lugar ao mesmo anel desenhado pelos glifos da cena (troca rápida, os
 *   dois iguais); até morphStart ele só gira;
 * - morphStart/morphLength: a linha se deforma, toda junta, do círculo até o contorno do triângulo,
 *   freando o giro até parar no fim (getRingSpin);
 * - fillStart/fillSpread: o miolo acende da borda (em fillStart) até o centro (fillStart + fillSpread),
 *   cada glifo num fade de fillFade. A linha do contorno vira o cromo da face quando a onda começa.
 * O glifo do centro termina de acender até o fim (1).
 */
export const ASSEMBLE_TIMING = {
  ringIn: 0.06,
  morphStart: 0.06,
  morphLength: 0.46,
  fillStart: 0.56,
  fillSpread: 0.3,
  fillFade: 0.1,
} as const
/**
 * O voo começa enquanto o 3D ainda termina de montar e o navegador perde quadros. Cada quadro
 * avança o voo no máximo isto, para um quadro atrasado não pular a transformação inteira.
 */
export const LOADER_MAX_FRAME_STEP_MS = 1000 / 30
/** Raio do anel em fração da altura do triângulo da abertura: folgado dentro do inscrito (1/3). */
export const LOADER_RADIUS_RATIO = 0.22
/**
 * Quanto o centro do círculo fica abaixo do meio da tela, em fração da altura do triângulo: a câmera
 * da abertura centraliza o triângulo pela altura (meio da tela a meia altura), e o centro do círculo
 * inscrito fica 1/6 da altura abaixo disso.
 */
export const LOADER_CENTER_DROP_RATIO = 1 / 6
/** Lado da célula dos glifos do anel em CSS (a cena usa de 7 a 10 px). */
export const LOADER_CELL_PX = 8
/**
 * Quantos traços formam cada fio do anel em CSS: mais de um por célula da volta até numa tela larga.
 * Os que caem na mesma célula se sobrepõem, como no shader.
 */
export const LOADER_RING_GLYPH_COUNT = 96
/**
 * Fios do anel, em células para dentro do raio: o contorno do prisma tem duas células de espessura,
 * e o shader encolhe essa faixa junto com o anel, o que dá dois fios colados.
 */
export const LOADER_RING_STRAND_INSETS = [0, 1] as const
/** Tinta da linha do anel (a mesma do shader, vec3(0.84, 0.88, 0.94)). */
export const LOADER_RING_INK: readonly [number, number, number] = [0.84, 0.88, 0.94]

/**
 * Peso de um traço do anel que está `behind` voltas atrás da cabeça (0 a 1): 1 na cabeça, caindo
 * pela cauda. O shader usa a mesma curva.
 */
export function getRingWeight(behind: number): number {
  const fraction = ((behind % 1) + 1) % 1
  return (1 - fraction) ** 1.6
}

/**
 * Opacidade relativa do traço com esse peso, a mesma que o shader dá à linha: transparência
 * mix(0.25, 1, peso) vezes brilho 0.3 + 0.9 × peso, dividida pelo brilho da cabeça (1.2).
 */
export function getRingOpacity(weight: number): number {
  return (0.25 + 0.75 * weight) * (0.3 + 0.9 * weight) / 1.2
}

export interface RingGlyph {
  /** Fração da volta (0 a 1), no sentido horário a partir do topo: o traço é a cabeça nela. */
  turn: number
  /** Direção da casa a partir do centro, em coordenadas de tela (y para baixo). */
  x: number
  y: number
  /** Direção do traço, a tangente do anel arredondada de 45 em 45 graus como no shader. */
  strokeAngle: number
  /** Quantas células para dentro do raio fica o fio deste traço. */
  inset: number
}

/** Traços do anel: cada fio com os seus igualmente espaçados. */
export function composeRingGlyphs(): RingGlyph[] {
  return LOADER_RING_STRAND_INSETS.flatMap(inset => Array.from({ length: LOADER_RING_GLYPH_COUNT }, (_, index) => {
    const turn = index / LOADER_RING_GLYPH_COUNT
    const angle = turn * 360
    const radians = turn * 2 * Math.PI
    return { turn, x: Math.sin(radians), y: -Math.cos(radians), strokeAngle: (Math.round(angle / 45) * 45) % 180, inset }
  }))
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

/** Posição da cabeça do anel, em voltas a partir do topo, após `elapsedSeconds` da animação CSS. */
export function getSpinnerHead(elapsedSeconds: number): number {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  return elapsed / LOADER_TURN_SECONDS
}

/**
 * Quadros-chave CSS da opacidade de um traço ao longo de uma volta: em 0% ele é a cabeça, e a
 * cauda apaga até 100%. Cada traço roda com um atraso igual à sua fração da volta.
 */
export function composeRingKeyframes(): string {
  const stopCount = 24
  return Array.from({ length: stopCount + 1 }, (_, index) => {
    const behind = index / stopCount
    const opacity = getRingOpacity(index === stopCount ? getRingWeight(0.9999) : getRingWeight(behind))
    return `${(behind * 100).toFixed(3)}% { opacity: ${opacity.toFixed(3)} }`
  }).join(' ')
}

/** Tempo do voo depois de um quadro de deltaMs, com o passo limitado a LOADER_MAX_FRAME_STEP_MS. */
export function getNextAssembleElapsedMs(elapsedMs: number, deltaMs: number) {
  return elapsedMs + Math.min(Math.max(deltaMs, 0), LOADER_MAX_FRAME_STEP_MS)
}

/**
 * Quanto a linha do loading já girou (radianos, sentido horário) na fração `assemble` da
 * transformação, contando do começo dela e até parar no fim da deformação. Começa na velocidade do
 * loading e freia por igual (desaceleração constante), então para sem tranco. O shader faz a mesma conta.
 */
export function getRingSpin(assemble: number): number {
  const spinEnd = ASSEMBLE_TIMING.morphStart + ASSEMBLE_TIMING.morphLength
  const progress = Math.min(Math.max(assemble, 0), spinEnd) / spinEnd
  return getRingSpinTotal() * (1 - (1 - progress) ** 2)
}

/** Giro total da linha até parar: metade do que daria na velocidade do loading pelo mesmo tempo. */
export function getRingSpinTotal(): number {
  const spinEndSeconds = (ASSEMBLE_TIMING.morphStart + ASSEMBLE_TIMING.morphLength) * LOADER_ASSEMBLE_SECONDS
  return Math.PI * spinEndSeconds / LOADER_TURN_SECONDS
}

/** Opacidade do loading em CSS durante a transformação: apaga enquanto a linha de glifos acende. */
export function getSpinnerOpacityDuringAssemble(assemble: number): number {
  return Math.min(1, Math.max(0, 1 - assemble / ASSEMBLE_TIMING.ringIn))
}
