// Loading da abertura da landing, sempre em ASCII. Duas metades que precisam bater:
// - o loading é um anel fino de traços em arco, com a cabeça acesa girando e a cauda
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
 * Quantos traços formam cada fio do anel: perto de um por célula da volta, para ficar tracejado. Na
 * tela pequena o anel encolhe e leva menos traços; com os 64, virariam pontinhos, e o contorno do
 * prisma nem teria glifos para todos. O shader usa essas mesmas casas enquanto é anel.
 */
export const LOADER_RING_GLYPH_COUNT = { regular: 64, compact: 24 } as const
/** Até estas medidas (largura ou altura, em px CSS) vale o anel compacto; AsciiSpinner.vue repete na @container. */
export const LOADER_COMPACT_MAX_SIZE = { width: 640, height: 480 } as const
/** Parte da casa ocupada pelo traço; o resto é o vão até o próximo. */
export const LOADER_RING_DASH_RATIO = 0.7
/** Espessura do traço do anel, em px CSS. */
export const LOADER_RING_STROKE_PX = 1.12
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

/** Traços por fio do anel nesta tela, a mesma escolha da @container do CSS. */
export function getRingGlyphCount(width: number, height: number): number {
  const isCompact = width <= LOADER_COMPACT_MAX_SIZE.width || height <= LOADER_COMPACT_MAX_SIZE.height
  return isCompact ? LOADER_RING_GLYPH_COUNT.compact : LOADER_RING_GLYPH_COUNT.regular
}

/**
 * Máscara dos traços do anel (repeating-conic-gradient): cada um centrado na sua casa, a primeira no
 * topo. As bordas são uma rampa curta, para a ponta do traço não serrilhar.
 */
export function composeRingDashMask(glyphCount: number): string {
  const period = 360 / glyphCount
  const dash = period * LOADER_RING_DASH_RATIO
  const ramp = period * 0.08
  const degrees = (value: number) => `${value.toFixed(4)}deg`
  return `repeating-conic-gradient(from ${degrees(-(dash + ramp) / 2)}, #0000 0deg, #000 ${degrees(ramp)}, #000 ${degrees(dash)}, #0000 ${degrees(dash + ramp)}, #0000 ${degrees(period)})`
}

/**
 * Máscara dos fios do anel (radial-gradient), de dentro para fora, em volta de var(--radius). O
 * navegador calcula cada pixel pela distância até o centro, então o círculo é exato.
 */
export function composeRingStrandMask(): string {
  const halfStroke = LOADER_RING_STROKE_PX / 2
  const halfRamp = 0.5
  const edges = [[-halfStroke - halfRamp, '#0000'], [-halfStroke + halfRamp, '#000'], [halfStroke - halfRamp, '#000'], [halfStroke + halfRamp, '#0000']] as const
  const stops = [...LOADER_RING_STRAND_INSETS].reverse().flatMap(inset => edges.map(([edge, color]) => {
    const offset = edge - inset * LOADER_CELL_PX
    return `${color} calc(var(--radius) ${offset < 0 ? '-' : '+'} ${Math.abs(offset).toFixed(3)}px)`
  }))
  return `radial-gradient(circle, ${stops.join(', ')})`
}

/**
 * Altura do triângulo da abertura em px CSS como expressão CSS (lvh e cqw), para o círculo ser
 * posicionado pelo servidor sem saber o tamanho da tela. A largura é a do contêiner, e não vw, que
 * conta a barra de rolagem e deixaria o anel maior que o da cena. Igual à projeção da câmera da abertura:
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

/** Posição da cabeça do anel, em voltas a partir do topo, após `elapsedSeconds` da animação CSS. */
export function getSpinnerHead(elapsedSeconds: number): number {
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  return elapsed / LOADER_TURN_SECONDS
}

/**
 * Paradas da cauda do anel, no sentido horário a partir do topo: a cabeça, acesa, fica no fim da
 * volta (o topo) e a cauda apaga atrás dela. O CSS gira este degradê inteiro.
 */
export function composeRingSweepStops(): { turn: number; opacity: number }[] {
  const stopCount = 24
  return Array.from({ length: stopCount + 1 }, (_, index) => {
    const turn = index / stopCount
    // Em 0 já é a ponta da cauda, e não a cabeça da volta seguinte.
    const weight = getRingWeight(index === 0 ? 0.9999 : 1 - turn)
    return { turn, opacity: Number(getRingOpacity(weight).toFixed(4)) }
  })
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
