// Letreiro "PRISMA / LAB" com o mesmo ASCII procedural e as mesmas ondas de metal líquido do prisma
// da landing (app/utils/prism-scene/engine.ts, shaders.ts e app/utils/candle-fabric/shader.ts).
// O texto em Geist Mono 800 vira uma máscara com chanfro suave; sobre ela correm as ondas líquidas
// que inclinam a normal do cromo e refletem as faixas de estúdio. Cada célula desenha o mesmo glifo
// vetorial do prisma (ponto nas sombras, traço seguindo os contornos, + / x e * nas altas luzes) e
// voa com o mesmo sopro do cursor, voltando ao lugar por mola.

const FONT_SIZE = 400
const LINE_HEIGHT = 0.96
/** Folga entre letras: abre uma coluna vazia entre elas (o A encostava no M e no L). */
const LETTER_SPACING_RATIO = 0.01
/** Largura do letreiro em unidades da cena líquida (escala compatível com PRISM_SIDE = 3). */
const WORLD_WIDTH = 4.2
/** Lado alvo da célula em px CSS: acompanha PRISM_CELL_PX (7 px) e encolhe em telas estreitas para manter a leitura. */
const MIN_CELL_PX = 4.6
const MAX_CELL_PX = 7
const TARGET_COLUMNS = 60
/** Margem transparente em volta do canvas para os glifos soprados não cortarem na borda do título. */
export const WORDMARK_SCATTER_PADDING_PX = 96

/** Parâmetros do cromo líquido e do chanfro das letras. */
const WAVE_NORMAL_STRENGTH = 0.25
const BEVEL_NORMAL_STRENGTH = 0.18
const POINTER_TILT_X = 0.24
const POINTER_TILT_Y = 0.16
const POINTER_FOLLOW_RATE = 4

/** Sopro do cursor sobre os glifos, com a mesma física do prisma (SCATTER_SIMULATION_FRAGMENT). */
const SCATTER_RADIUS_PX = 105
const SCATTER_STRENGTH = 12
const SCATTER_RETURN_SECONDS = 1.2
const MAX_POINTER_SPEED = 4000
const POINTER_VELOCITY_DECAY = 14
const MAX_STEP_SECONDS = 1 / 30
const QUARTER_TURN = Math.PI / 4
const DIAGONAL_UNIT = Math.SQRT1_2

/** Fator de suavização do chanfro da máscara (em pixels do buffer de amostragem). */
const MASK_SCALE = 0.35
const BEVEL_BLUR_RADIUS = 4

/**
 * Borda do letreiro no celular: no telefone o prisma e o feixe passam bem atrás das letras e os
 * glifos se misturam aos dele. Uma placa escura dentro da letra, um halo escuro em volta e um traço
 * claro no contorno recortam o PRISMA / LAB do fundo.
 */
const NARROW_QUERY = '(max-width: 720px)'
const OUTLINE_THRESHOLD = 0.5
const PLATE_COLOR = 'rgba(7,8,10,0.82)'
const HALO_COLOR = 'rgba(7,8,10,0.9)'
const HALO_WIDTH_CELLS = 1.5
const OUTLINE_COLOR = 'rgba(236,240,245,0.92)'
const MIN_OUTLINE_WIDTH_PX = 1

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
const smoothstep = (edge0: number, edge1: number, value: number) => {
  const scaled = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return scaled * scaled * (3 - 2 * scaled)
}

/** Hash determinístico por célula (mesmo padrão de CELL_HASH no shader do prisma). */
const getCellHash = (column: number, row: number) => {
  const raw = Math.sin(column * 41.3 + row * 289.1) * 43758.5453
  return raw - Math.floor(raw)
}

/** Ruído 2D suave para o redemoinho do sopro (mesma fórmula de NOISE em shaders.ts). */
const getNoiseHash = (x: number, y: number) => {
  const raw = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return raw - Math.floor(raw)
}

const sampleNoise = (x: number, y: number) => {
  const integerX = Math.floor(x)
  const integerY = Math.floor(y)
  const fractionX = x - integerX
  const fractionY = y - integerY
  const weightX = fractionX * fractionX * (3 - 2 * fractionX)
  const weightY = fractionY * fractionY * (3 - 2 * fractionY)
  const bottom = mix(getNoiseHash(integerX, integerY), getNoiseHash(integerX + 1, integerY), weightX)
  const top = mix(getNoiseHash(integerX, integerY + 1), getNoiseHash(integerX + 1, integerY + 1), weightX)
  return mix(bottom, top, weightY)
}

export interface LiquidWaveSample {
  height: number
  gradientX: number
  gradientY: number
}

/**
 * Mesma função de ondas líquidas do prisma (LIQUID_FUNCTION em engine.ts) e seu gradiente analítico
 * no plano do letreiro, para inclinar a normal e fazer os reflexos escorrerem pelas letras.
 */
export const evaluateLiquidWave = (worldX: number, worldY: number, timeSeconds: number): LiquidWaveSample => {
  const phaseFirstX = worldX * 2.1 + timeSeconds * 0.9
  const phaseFirstY = worldY * 2.7 - timeSeconds * 0.7
  const phaseSecond = worldX * 1.3 + timeSeconds * 1.1
  const phaseThird = (worldX + worldY) * 3.4 - timeSeconds * 1.3

  const sinFirstX = Math.sin(phaseFirstX)
  const cosFirstX = Math.cos(phaseFirstX)
  const sinFirstY = Math.sin(phaseFirstY)
  const cosFirstY = Math.cos(phaseFirstY)
  const cosThird = Math.cos(phaseThird)

  return {
    height: 0.5 * sinFirstX * sinFirstY + 0.3 * Math.sin(phaseSecond) + 0.2 * Math.sin(phaseThird),
    gradientX: 1.05 * cosFirstX * sinFirstY + 0.39 * Math.cos(phaseSecond) + 0.68 * cosThird,
    gradientY: 1.35 * sinFirstX * cosFirstY + 0.68 * cosThird,
  }
}

/**
 * Luminância do cromo refletindo o estúdio (faixas diagonais e horizontais como em
 * createStudioEnvironment do prisma), a partir da normal inclinada pelas ondas e pelo chanfro.
 */
export const evaluateChromeLuminance = (normalX: number, normalY: number, normalZ: number): number => {
  // Raio refletido para câmera de frente (V = 0, 0, 1): R = 2 * N.z * N - V.
  const reflectedX = 2 * normalZ * normalX
  const reflectedY = 2 * normalZ * normalY
  const reflectedZ = Math.max(0.25, 2 * normalZ * normalZ - 1)
  const projectedX = reflectedX / reflectedZ
  const projectedY = reflectedY / reflectedZ

  // Faixas de luz do estúdio: uma diagonal principal, uma secundária cruzada e um rebatimento no topo.
  const primaryBand = projectedX * 0.78 + projectedY * 0.62 - 0.16
  const secondaryBand = projectedX * 0.52 - projectedY * 0.85 + 0.48
  const topBand = projectedY - 0.45

  const studioAmbient = 0.088
  const primaryLight = 0.54 * Math.exp(-(primaryBand * primaryBand) / (2 * 0.19 * 0.19))
  const secondaryLight = 0.36 * Math.exp(-(secondaryBand * secondaryBand) / (2 * 0.15 * 0.15))
  const topLight = 0.24 * Math.exp(-(topBand * topBand) / (2 * 0.17 * 0.17))
  const edgeRim = (1 - clamp(normalZ, 0, 1)) * 0.22

  return clamp(studioAmbient + primaryLight + secondaryLight + topLight + edgeRim, 0, 1)
}

export type PrismGlyphKind = 'dot' | 'dash' | 'cross' | 'star'

export interface PrismGlyphSpec {
  kind: PrismGlyphKind
  /** Raio do ponto ou espessura total do traço (em fração da célula). */
  size: number
  /** Direção unitária do traço principal (arredondada em passos de 45°, como em GLSL_GLYPH). */
  directionX: number
  directionY: number
}

/**
 * Converte brilho, energia e fluxo na geometria exata de GLSL_GLYPH (candle-fabric/shader.ts):
 * ponto abaixo de 0,42; traço único entre 0,42 e 0,78; cruz (+/x) até 0,90; estrela (*) acima.
 */
export const getPrismGlyphSpec = (brightness: number, energy: number, flowX: number, flowY: number): PrismGlyphSpec => {
  if (energy < 0.42) {
    return {
      kind: 'dot',
      size: 0.07 + 0.27 * brightness + 0.08 * energy,
      directionX: 1,
      directionY: 0,
    }
  }
  const angle = Math.atan2(flowY, flowX)
  const snapped = Math.floor(angle / QUARTER_TURN + 0.5) * QUARTER_TURN
  const kind: PrismGlyphKind = energy > 0.9 ? 'star' : energy > 0.78 ? 'cross' : 'dash'
  return {
    kind,
    size: 2 * (0.048 + 0.026 * brightness),
    directionX: Math.cos(snapped),
    directionY: Math.sin(snapped),
  }
}

/**
 * Cor exata dos glifos do prisma (ASCII_PARTICLE_FRAGMENT em shaders.ts): cromo frio nas sombras,
 * puxando para o verde da marca nas altas luzes, clareando quando soprado pelo cursor.
 */
export const getPrismGlyphColor = (energy: number, scatter: number, alpha = 1): string => {
  const accentMix = smoothstep(0.55, 1, energy)
  let red = mix(0.62, 0.86, accentMix)
  let green = mix(0.66, 0.97, accentMix)
  let blue = mix(0.72, 0.76, accentMix)
  const scatterMix = clamp(scatter, 0, 1) * 0.6
  red = mix(red, 0.95, scatterMix)
  green = mix(green, 0.96, scatterMix)
  blue = mix(blue, 0.9, scatterMix)
  const level = (0.55 + 0.95 * energy) * (1 + 0.45 * clamp(scatter, 0, 1))
  const channelRed = Math.round(clamp(red * level, 0, 1) * 255)
  const channelGreen = Math.round(clamp(green * level, 0, 1) * 255)
  const channelBlue = Math.round(clamp(blue * level, 0, 1) * 255)
  if (alpha >= 0.995) return `rgb(${channelRed},${channelGreen},${channelBlue})`
  return `rgba(${channelRed},${channelGreen},${channelBlue},${clamp(alpha, 0, 1).toFixed(3)})`
}

/** Desfoque separável em caixa (3 passadas aproximam uma gaussiana) para gerar o chanfro das letras. */
const blurMask = (source: Float32Array, width: number, height: number, radius: number): Float32Array => {
  let current = new Float32Array(source)
  let scratch = new Float32Array(source.length)
  const span = radius * 2 + 1
  for (let pass = 0; pass < 2; pass++) {
    for (let row = 0; row < height; row++) {
      const rowOffset = row * width
      for (let column = 0; column < width; column++) {
        let sum = 0
        for (let offset = -radius; offset <= radius; offset++) {
          const sampleColumn = clamp(column + offset, 0, width - 1)
          sum += current[rowOffset + sampleColumn]!
        }
        scratch[rowOffset + column] = sum / span
      }
    }
    for (let column = 0; column < width; column++) {
      for (let row = 0; row < height; row++) {
        let sum = 0
        for (let offset = -radius; offset <= radius; offset++) {
          const sampleRow = clamp(row + offset, 0, height - 1)
          sum += scratch[sampleRow * width + column]!
        }
        current[row * width + column] = sum / span
      }
    }
  }
  return current
}

export interface WordmarkField {
  width: number
  height: number
  /** Cobertura de tinta (0..1) em cada pixel da máscara do letreiro. */
  alpha: Float32Array
  /**
   * Tabela de áreas acumuladas da máscara em alta resolução, para a cobertura exata de cada célula.
   * A redução do drawImage desloca as letras em até 0,4 px conforme a posição, o que entortava o M.
   */
  inkIntegral: InkIntegral
  /** Gradiente do chanfro para fora das bordas das letras (eixo X e eixo Y para cima). */
  bevelX: Float32Array
  bevelY: Float32Array
  /** Centro da primeira letra e avanço de uma letra para a outra (a Geist Mono é monoespaçada). */
  letterCenterX: number
  letterAdvance: number
  /** Topo e base das maiúsculas de cada linha ("PRISMA" e "LAB"). */
  lines: WordmarkLine[]
}

export interface InkIntegral {
  table: Float64Array
  width: number
  height: number
  /** Conversão de pixels da máscara reduzida para a alta resolução: alta = (máscara + offset) / scale. */
  scaleX: number
  scaleY: number
  offsetX: number
  offsetY: number
}

export interface WordmarkLine {
  capTop: number
  baseline: number
}

/** Retângulo em pixels da máscara em alta resolução. */
export interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}

/** Ponto em pixels da máscara em alta resolução. */
export interface Point {
  x: number
  y: number
}

/** Geometria do M maiúsculo clássico: duas hastes verticais retas e um V central de diagonais paralelas. */
export interface ClassicMShape {
  leftStem: Rectangle
  rightStem: Rectangle
  centerV: Point[]
}

/**
 * Monta um M maiúsculo clássico dentro da mesma caixa horizontal e altura do M da fonte: duas hastes
 * verticais iguais e um V diagonal simétrico de espessura uniforme que desce até a base, com vãos
 * triangulares abertos e sem haste vertical pendurada no meio.
 */
export const composeClassicMShape = (
  outerLeft: number,
  outerRight: number,
  capTop: number,
  baseline: number,
  fontStemWidth: number,
): ClassicMShape => {
  const letterWidth = outerRight - outerLeft
  const capHeight = baseline - capTop
  const middleCenter = (outerLeft + outerRight) / 2
  const stemWidth = Math.min(fontStemWidth * 0.9, letterWidth * 0.215)
  const apexHalfWidth = stemWidth * 0.42
  const topShoulderWidth = stemWidth * 1.1
  const innerApexY = capTop + capHeight * 0.65
  // Inclinação única para borda interna e externa de cada braço do V, mantendo espessura uniforme.
  const diagonalSlopeX = (middleCenter - (outerLeft + topShoulderWidth)) / (innerApexY - capTop)
  const diagonalJoinY = clamp(
    baseline - (middleCenter - apexHalfWidth - (outerLeft + stemWidth)) / diagonalSlopeX,
    capTop + stemWidth * 0.5,
    baseline,
  )

  return {
    leftStem: { x: outerLeft, y: capTop, width: stemWidth, height: capHeight },
    rightStem: { x: outerRight - stemWidth, y: capTop, width: stemWidth, height: capHeight },
    centerV: [
      { x: outerLeft + topShoulderWidth, y: capTop },
      { x: middleCenter, y: innerApexY },
      { x: outerRight - topShoulderWidth, y: capTop },
      { x: outerRight - stemWidth * 0.25, y: capTop },
      { x: outerRight - stemWidth, y: diagonalJoinY },
      { x: middleCenter + apexHalfWidth, y: baseline },
      { x: middleCenter - apexHalfWidth, y: baseline },
      { x: outerLeft + stemWidth, y: diagonalJoinY },
      { x: outerLeft + stemWidth * 0.25, y: capTop },
    ],
  }
}

/**
 * Substitui o M da Geist Mono na máscara em alta resolução pelo M clássico calculado em
 * composeClassicMShape, mantendo a mesma caixa horizontal, altura e peso visual das demais letras.
 */
const redrawClassicM = (context: CanvasRenderingContext2D, centerX: number, capTop: number, baseline: number) => {
  const capHeight = baseline - capTop
  const halfSpan = Math.round(capHeight * 0.45)
  const left = Math.round(centerX) - halfSpan
  const span = halfSpan * 2 + 1
  const isInk = (pixels: Uint8ClampedArray, index: number) => pixels[index * 4 + 3]! > 127
  const findInkRun = (pixels: Uint8ClampedArray, from: number, isInsideRun: boolean) => {
    let start = from
    let end = from
    while (start > 0 && isInk(pixels, start - 1) === isInsideRun) start--
    while (end < span - 1 && isInk(pixels, end + 1) === isInsideRun) end++
    return { start, end }
  }
  const floorRow = context.getImageData(left, Math.round(baseline - capHeight * 0.03), span, 1).data
  if (isInk(floorRow, halfSpan)) return
  const gap = findInkRun(floorRow, halfSpan, false)
  if (gap.start === 0 || gap.end === span - 1) return
  const leftLeg = findInkRun(floorRow, gap.start - 1, true)
  const rightLeg = findInkRun(floorRow, gap.end + 1, true)
  const outerLeft = left + leftLeg.start
  const outerRight = left + rightLeg.end + 1
  const fontStemWidth = Math.min(leftLeg.end - leftLeg.start + 1, rightLeg.end - rightLeg.start + 1)

  const horizontalClearPadding = 2
  const verticalClearPadding = 6
  context.clearRect(
    outerLeft - horizontalClearPadding,
    capTop - verticalClearPadding,
    outerRight - outerLeft + horizontalClearPadding * 2,
    capHeight + verticalClearPadding * 2,
  )

  const { leftStem, rightStem, centerV } = composeClassicMShape(outerLeft, outerRight, capTop, baseline, fontStemWidth)
  context.fillStyle = '#fff'
  context.fillRect(leftStem.x, leftStem.y, leftStem.width, leftStem.height)
  context.fillRect(rightStem.x, rightStem.y, rightStem.width, rightStem.height)
  const [firstPoint, ...otherPoints] = centerV
  if (!firstPoint) return
  context.beginPath()
  context.moveTo(firstPoint.x, firstPoint.y)
  for (const point of otherPoints) context.lineTo(point.x, point.y)
  context.closePath()
  context.fill()
}

/**
 * Acha na máscara o topo e a base reais das maiúsculas de uma linha, perto da estimativa das métricas
 * do canvas (que erram ~1 px depois da redução da máscara). Usa as linhas com bastante tinta, para
 * ignorar o leve transbordo das curvas de S e R, e lê a fração da linha de borda para precisão abaixo do pixel.
 */
const measureLineEdges = (alpha: Float32Array, width: number, height: number, estimate: WordmarkLine): WordmarkLine => {
  const searchRadius = 4
  const firstRow = clamp(Math.floor(estimate.capTop) - searchRadius, 0, height - 1)
  const lastRow = clamp(Math.ceil(estimate.baseline) + searchRadius, 0, height - 1)
  const rowInk: number[] = []
  for (let row = firstRow; row <= lastRow; row++) {
    let sum = 0
    for (let column = 0; column < width; column++) sum += alpha[row * width + column]!
    rowInk.push(sum)
  }
  const maxInk = Math.max(...rowInk)
  if (!(maxInk > 0)) return estimate
  // Primeira e última linha com tinta firme; a vizinha de dentro serve de referência de linha cheia.
  const threshold = maxInk * 0.25
  const topIndex = rowInk.findIndex(ink => ink > threshold)
  const bottomIndex = rowInk.findLastIndex(ink => ink > threshold)
  if (topIndex < 0 || bottomIndex <= topIndex) return estimate
  const topFull = rowInk[Math.min(bottomIndex, topIndex + 1)]!
  const bottomFull = rowInk[Math.max(topIndex, bottomIndex - 1)]!
  const topFraction = topFull > 0 ? clamp(rowInk[topIndex]! / topFull, 0, 1) : 1
  const bottomFraction = bottomFull > 0 ? clamp(rowInk[bottomIndex]! / bottomFull, 0, 1) : 1
  return {
    capTop: firstRow + topIndex + 1 - topFraction,
    baseline: firstRow + bottomIndex + bottomFraction,
  }
}

const WORDMARK_LINES = ['PRISMA', 'LAB']

/**
 * Centro horizontal da tinta de uma letra, medido na letra rasterizada a partir do ponto onde ela é
 * desenhada. As medidas actualBoundingBox do canvas vêm arredondadas e erram alguns pixels.
 */
const measureInkCenter = (font: string, letter: string, advance: number): number => {
  const canvas = document.createElement('canvas')
  const margin = Math.ceil(advance * 0.5)
  canvas.width = Math.ceil(advance) + margin * 2
  canvas.height = Math.ceil(FONT_SIZE * 1.2)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.font = font
  context.fillStyle = '#fff'
  context.fillText(letter, margin, FONT_SIZE)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  let left = canvas.width
  let right = -1
  for (let column = 0; column < canvas.width; column++) {
    for (let row = 0; row < canvas.height; row++) {
      if (pixels[(row * canvas.width + column) * 4 + 3]! > 127) {
        left = Math.min(left, column)
        right = Math.max(right, column)
        break
      }
    }
  }
  if (right < 0) return advance / 2
  return (left + right + 1) / 2 - margin
}

/** Renderiza "PRISMA / LAB" em Geist Mono 800 e calcula a máscara e o relevo de chanfro uma só vez. */
export const composeWordmarkField = (fontFamily: string): WordmarkField => {
  const highResolutionCanvas = document.createElement('canvas')
  const context = highResolutionCanvas.getContext('2d', { willReadFrequently: true })!
  const font = `800 ${FONT_SIZE}px ${fontFamily}`
  context.font = font
  context.letterSpacing = `${LETTER_SPACING_RATIO * FONT_SIZE}px`
  const metrics = context.measureText('PRISMA')
  const lineHeight = FONT_SIZE * LINE_HEIGHT
  const ascent = metrics.actualBoundingBoxAscent || FONT_SIZE * 0.72
  const paddingX = Math.ceil(FONT_SIZE * 0.04)
  const fullWidth = Math.ceil(metrics.width + paddingX * 2)
  const fullHeight = Math.ceil(lineHeight * 2)
  const letterSpacing = LETTER_SPACING_RATIO * FONT_SIZE
  // Medidas sem o espaçamento extra: avanço natural da fonte e altura das maiúsculas pelo I, que tem topo reto.
  context.letterSpacing = '0px'
  const naturalAdvance = context.measureText('M').width
  const capHeight = context.measureText('I').actualBoundingBoxAscent || FONT_SIZE * 0.7

  highResolutionCanvas.width = fullWidth
  highResolutionCanvas.height = fullHeight
  context.font = font
  context.letterSpacing = '0px'
  context.fillStyle = '#fff'
  const baselineOffset = (lineHeight - ascent) / 2 + ascent
  const letterStep = naturalAdvance + letterSpacing
  // Cada letra com a tinta centrada na sua caixa: a grade se alinha às caixas, e assim I, M e A saem espelhados.
  const inkCenters = new Map<string, number>()
  WORDMARK_LINES.forEach((text, lineIndex) => {
    ;[...text].forEach((letter, letterIndex) => {
      if (!inkCenters.has(letter)) inkCenters.set(letter, measureInkCenter(font, letter, naturalAdvance))
      const boxCenter = paddingX + letterIndex * letterStep + naturalAdvance / 2
      context.fillText(letter, boxCenter - inkCenters.get(letter)!, baselineOffset + lineIndex * lineHeight)
    })
  })
  redrawClassicM(context, paddingX + 'PRISMA'.indexOf('M') * letterStep + naturalAdvance / 2, baselineOffset - capHeight, baselineOffset)

  const width = Math.max(1, Math.round(fullWidth * MASK_SCALE))
  const height = Math.max(1, Math.round(fullHeight * MASK_SCALE))
  const scaledCanvas = document.createElement('canvas')
  scaledCanvas.width = width
  scaledCanvas.height = height
  const scaledContext = scaledCanvas.getContext('2d', { willReadFrequently: true })!
  scaledContext.drawImage(highResolutionCanvas, 0, 0, width, height)
  const pixels = scaledContext.getImageData(0, 0, width, height).data
  const highResolutionPixels = context.getImageData(0, 0, fullWidth, fullHeight).data
  const highResolutionAlpha = new Float32Array(fullWidth * fullHeight)
  for (let index = 0; index < highResolutionAlpha.length; index++) highResolutionAlpha[index] = highResolutionPixels[index * 4 + 3]! / 255

  const alpha = new Float32Array(width * height)
  let minColumn = width
  let maxColumn = 0
  let minRow = height
  let maxRow = 0
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const value = pixels[(row * width + column) * 4]! / 255
      alpha[row * width + column] = value
      if (value > 0.05) {
        if (column < minColumn) minColumn = column
        if (column > maxColumn) maxColumn = column
        if (row < minRow) minRow = row
        if (row > maxRow) maxRow = row
      }
    }
  }

  // Recorta as margens vazias ao redor das letras para o letreiro alinhar rente ao texto abaixo.
  const margin = 2
  const cropLeft = minColumn <= maxColumn ? Math.max(0, minColumn - margin) : 0
  const cropTop = minRow <= maxRow ? Math.max(0, minRow - margin) : 0
  const cropWidth = minColumn <= maxColumn ? Math.min(width - cropLeft, maxColumn - cropLeft + 1 + margin) : width
  const cropHeight = minRow <= maxRow ? Math.min(height - cropTop, maxRow - cropTop + 1 + margin) : height

  const croppedAlpha = new Float32Array(cropWidth * cropHeight)
  for (let row = 0; row < cropHeight; row++) {
    for (let column = 0; column < cropWidth; column++) {
      croppedAlpha[row * cropWidth + column] = alpha[(row + cropTop) * width + (column + cropLeft)]!
    }
  }

  const blurred = blurMask(croppedAlpha, cropWidth, cropHeight, BEVEL_BLUR_RADIUS)
  const bevelX = new Float32Array(cropWidth * cropHeight)
  const bevelY = new Float32Array(cropWidth * cropHeight)
  for (let row = 0; row < cropHeight; row++) {
    const rowAbove = Math.max(0, row - 1)
    const rowBelow = Math.min(cropHeight - 1, row + 1)
    for (let column = 0; column < cropWidth; column++) {
      const columnLeft = Math.max(0, column - 1)
      const columnRight = Math.min(cropWidth - 1, column + 1)
      const index = row * cropWidth + column
      // O gradiente do borrão aponta para dentro da letra; negado, inclina a normal para fora como chanfro.
      const slopeX = (blurred[row * cropWidth + columnRight]! - blurred[row * cropWidth + columnLeft]!) * 2.5
      const slopeY = (blurred[rowBelow * cropWidth + column]! - blurred[rowAbove * cropWidth + column]!) * 2.5
      bevelX[index] = clamp(-slopeX, -1, 1)
      // Y da cena aponta para cima (inverso do índice de linha da imagem).
      bevelY[index] = clamp(slopeY, -1, 1)
    }
  }

  // Medidas da fonte no espaço da máscara recortada, para a grade se alinhar às letras.
  const scaleX = width / fullWidth
  const scaleY = height / fullHeight
  const letterCenterX = (paddingX + naturalAdvance / 2) * scaleX - cropLeft
  const letterAdvance = (naturalAdvance + letterSpacing) * scaleX
  const lines = [0, 1].map(lineIndex => {
    const estimatedBaseline = (baselineOffset + lineIndex * lineHeight) * scaleY - cropTop
    return measureLineEdges(croppedAlpha, cropWidth, cropHeight, {
      capTop: estimatedBaseline - capHeight * scaleY,
      baseline: estimatedBaseline,
    })
  })

  return {
    width: cropWidth,
    height: cropHeight,
    alpha: croppedAlpha,
    inkIntegral: {
      table: composeIntegralTable(highResolutionAlpha, fullWidth, fullHeight),
      width: fullWidth,
      height: fullHeight,
      scaleX,
      scaleY,
      offsetX: cropLeft,
      offsetY: cropTop,
    },
    bevelX,
    bevelY,
    letterCenterX,
    letterAdvance,
    lines,
  }
}

/** Tabela de áreas acumuladas: cada posição guarda a soma da cobertura acima e à esquerda dela. */
export const composeIntegralTable = (values: Float32Array, width: number, height: number): Float64Array => {
  const stride = width + 1
  const table = new Float64Array(stride * (height + 1))
  for (let row = 0; row < height; row++) {
    let rowSum = 0
    for (let column = 0; column < width; column++) {
      rowSum += values[row * width + column]!
      table[(row + 1) * stride + column + 1] = table[row * stride + column + 1]! + rowSum
    }
  }
  return table
}

/**
 * Média exata da cobertura num retângulo em pixels da máscara (bordas fracionárias incluídas). Dentro
 * de cada pixel a área acumulada varia de forma bilinear, então interpolar a tabela é exato. Com a
 * amostragem 2×2 de antes, uma borda reta podia dar 0,50 de um lado da letra e 0,38 do outro.
 */
export const getAreaCoverage = (
  table: Float64Array, width: number, height: number,
  left: number, top: number, right: number, bottom: number,
): number => {
  const stride = width + 1
  const getAccumulated = (x: number, y: number) => {
    const clampedX = clamp(x, 0, width)
    const clampedY = clamp(y, 0, height)
    const column = Math.min(width - 1, Math.floor(clampedX))
    const row = Math.min(height - 1, Math.floor(clampedY))
    const fractionX = clampedX - column
    const fractionY = clampedY - row
    const topLeft = table[row * stride + column]!
    const topRight = table[row * stride + column + 1]!
    const bottomLeft = table[(row + 1) * stride + column]!
    const bottomRight = table[(row + 1) * stride + column + 1]!
    return mix(mix(topLeft, topRight, fractionX), mix(bottomLeft, bottomRight, fractionX), fractionY)
  }
  const area = (right - left) * (bottom - top)
  if (!(area > 0)) return 0
  const sum = getAccumulated(right, bottom) - getAccumulated(left, bottom) - getAccumulated(right, top) + getAccumulated(left, top)
  return clamp(sum / area, 0, 1)
}

/** Cobertura exata de um retângulo dado em pixels da máscara reduzida, lida na alta resolução. */
export const getFieldCoverage = (ink: InkIntegral, left: number, top: number, right: number, bottom: number) =>
  getAreaCoverage(
    ink.table, ink.width, ink.height,
    (left + ink.offsetX) / ink.scaleX, (top + ink.offsetY) / ink.scaleY,
    (right + ink.offsetX) / ink.scaleX, (bottom + ink.offsetY) / ink.scaleY,
  )

/** Amostragem bilinear na máscara pré-calculada do letreiro. */
const sampleField = (buffer: Float32Array, width: number, height: number, u: number, v: number) => {
  const sampleX = clamp(u * width - 0.5, 0, width - 1)
  const sampleY = clamp(v * height - 0.5, 0, height - 1)
  const left = Math.floor(sampleX)
  const top = Math.floor(sampleY)
  const right = Math.min(width - 1, left + 1)
  const bottom = Math.min(height - 1, top + 1)
  const weightX = sampleX - left
  const weightY = sampleY - top
  const upper = mix(buffer[top * width + left]!, buffer[top * width + right]!, weightX)
  const lower = mix(buffer[bottom * width + left]!, buffer[bottom * width + right]!, weightX)
  return mix(upper, lower, weightY)
}

export interface GridLayout {
  columns: number
  rows: number
  /** Borda esquerda da coluna 0 e lados da célula, em pixels da máscara. */
  originX: number
  cellWidth: number
  cellHeight: number
  /** Centro vertical de cada linha da grade, em pixels da máscara. */
  rowCenters: Float64Array
  /** 1 nas linhas dentro da faixa das maiúsculas; fora dela (vão entre as linhas, margens) fica vazio. */
  capRowMask: Uint8Array
}

/**
 * Alinha a grade às letras para elas saírem espelhadas como na fonte, em qualquer tamanho de tela.
 * Com a grade numa fase qualquer, a barra de cima do I podia sair com 4 linhas e a de baixo com 3, e
 * o tronco fora do centro. Aqui cada letra ocupa um número inteiro de colunas, e o topo e a base das
 * maiúsculas de cada linha caem em divisas de linhas. A divisa entre duas letras cai no meio de uma
 * coluna, para o vão entre elas virar uma coluna vazia em vez de se dividir entre duas meio cheias.
 * A célula fica um pouco mais alta ou mais larga que o alvo (no máximo meia célula ao longo de uma letra).
 */
export const composeGridLayout = (
  metrics: Pick<WordmarkField, 'width' | 'height' | 'letterCenterX' | 'letterAdvance' | 'lines'>,
  targetCell: number,
): GridLayout => {
  const columnsPerLetter = Math.max(1, Math.round(metrics.letterAdvance / targetCell))
  const cellWidth = metrics.letterAdvance / columnsPerLetter
  // A caixa da primeira letra começa no meio de uma coluna; recua colunas inteiras até cobrir a borda da máscara.
  const firstColumnLeft = metrics.letterCenterX - metrics.letterAdvance / 2 - cellWidth / 2
  const originX = firstColumnLeft - Math.ceil(firstColumnLeft / cellWidth) * cellWidth
  const columns = Math.max(1, Math.ceil((metrics.width - originX) / cellWidth - 1e-6))

  const [firstLine, ...otherLines] = metrics.lines
  if (!firstLine) {
    const rows = Math.max(1, Math.round(metrics.height / cellWidth))
    const rowCenters = Float64Array.from({ length: rows }, (_, row) => (row + 0.5) * cellWidth)
    return { columns, rows, originX, cellWidth, cellHeight: cellWidth, rowCenters, capRowMask: new Uint8Array(rows).fill(1) }
  }
  const capHeight = firstLine.baseline - firstLine.capTop
  const capRows = Math.max(1, Math.round(capHeight / targetCell))
  const cellHeight = capHeight / capRows

  // Cada linha de texto tem sua própria âncora; as linhas vazias entre elas se dividem ao meio.
  const centers: number[] = []
  const rowsAbove = Math.max(0, Math.round(firstLine.capTop / cellHeight))
  for (let row = -rowsAbove; row < capRows; row++) centers.push(firstLine.capTop + (row + 0.5) * cellHeight)
  let previousLine = firstLine
  for (const line of otherLines) {
    const gapRows = Math.max(0, Math.round((line.capTop - previousLine.baseline) / cellHeight))
    const upperGapRows = Math.floor(gapRows / 2)
    for (let row = 0; row < upperGapRows; row++) centers.push(previousLine.baseline + (row + 0.5) * cellHeight)
    for (let row = upperGapRows - gapRows; row < capRows; row++) centers.push(line.capTop + (row + 0.5) * cellHeight)
    previousLine = line
  }
  const rowsBelow = Math.max(0, Math.round((metrics.height - previousLine.baseline) / cellHeight))
  for (let row = 0; row < rowsBelow; row++) centers.push(previousLine.baseline + (row + 0.5) * cellHeight)

  // O leve transbordo das curvas (topo e base do S) cairia sozinho numa linha de fora, como um + solto.
  const capRowMask = Uint8Array.from(centers, center =>
    metrics.lines.some(line => center > line.capTop && center < line.baseline) ? 1 : 0)
  return { columns, rows: centers.length, originX, cellWidth, cellHeight, rowCenters: Float64Array.from(centers), capRowMask }
}

/**
 * Quando a borda de uma barra reta cai no meio de uma célula, o canto dela fica com a cobertura
 * multiplicada das duas bordas (ex.: 0,5 × 0,4 = 0,2) e some, enquanto as bordas vizinhas ficam.
 * Isso arredondava só um lado das barras: a base do I virava um degrau (7, 9, 9 células). Aqui o
 * canto de um retângulo recebe a cobertura da borda mais fraca. Só vale onde a cobertura é mesmo o
 * produto das bordas, com o miolo cheio e o lado de fora vazio, para não engordar diagonais e curvas.
 */
export const squareRectangleCorners = (coverage: Float32Array, columns: number, rows: number): Float32Array => {
  const squared = new Float32Array(coverage)
  const getCoverage = (column: number, row: number) =>
    column < 0 || row < 0 || column >= columns || row >= rows ? 0 : coverage[row * columns + column]!
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const cornerCoverage = getCoverage(column, row)
      if (cornerCoverage >= 0.98) continue
      for (const stepY of [-1, 1]) {
        for (const stepX of [-1, 1]) {
          const verticalEdge = getCoverage(column, row + stepY)
          const horizontalEdge = getCoverage(column + stepX, row)
          const isInsideFull = getCoverage(column + stepX, row + stepY) >= 0.9
          const isOutsideEmpty = getCoverage(column, row - stepY) <= 0.1 && getCoverage(column - stepX, row) <= 0.1
          const areEdgesPartial = verticalEdge < 0.98 && horizontalEdge < 0.98
          const isProductOfEdges = Math.abs(cornerCoverage - verticalEdge * horizontalEdge) <= 0.08
          if (!isInsideFull || !isOutsideEmpty || !areEdgesPartial || !isProductOfEdges) continue
          const index = row * columns + column
          squared[index] = Math.max(squared[index]!, Math.min(verticalEdge, horizontalEdge))
        }
      }
    }
  }
  return squared
}

/**
 * Quando a borda reta de uma haste cai no meio de uma coluna, essa coluna inteira fica com cobertura
 * parcial (ex.: 0,45 ao longo da haste do B) e vira uma fileira de glifos translúcidos colada à letra,
 * que não acompanha o brilho do cromo do resto. Aqui a borda reta escolhe um lado: com metade ou mais
 * de tinta a célula fica cheia, com menos fica vazia. Só vale para bordas retas (a vizinha de um lado
 * cheia, a do outro vazia e a de cima ou de baixo com a mesma cobertura), para não mexer em curvas e diagonais.
 */
export const snapStraightEdges = (coverage: Float32Array, columns: number, rows: number): Float32Array => {
  const snapped = new Float32Array(coverage)
  const isInside = (column: number, row: number) => column >= 0 && row >= 0 && column < columns && row < rows
  const getOriginal = (column: number, row: number) => (isInside(column, row) ? coverage[row * columns + column]! : 0)
  const getCurrent = (column: number, row: number) => (isInside(column, row) ? snapped[row * columns + column]! : 0)
  const isSameRun = (value: number, neighbor: number) => Math.abs(value - neighbor) <= 0.06
  // Duas passadas: depois que as bordas se decidem, os cantos entre elas também ficam com vizinhas cheias ou vazias.
  for (let pass = 0; pass < 2; pass++) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column
        const value = coverage[index]!
        if (value <= 0.02 || value >= 0.98 || snapped[index]! === 0 || snapped[index]! === 1) continue
        const isVerticalEdge = [-1, 1].some(step => getCurrent(column + step, row) >= 0.9 && getCurrent(column - step, row) <= 0.1)
          && (isSameRun(value, getOriginal(column, row - 1)) || isSameRun(value, getOriginal(column, row + 1)))
        const isHorizontalEdge = [-1, 1].some(step => getCurrent(column, row + step) >= 0.9 && getCurrent(column, row - step) <= 0.1)
          && (isSameRun(value, getOriginal(column - 1, row)) || isSameRun(value, getOriginal(column + 1, row)))
        if (isVerticalEdge || isHorizontalEdge) snapped[index] = value >= 0.5 ? 1 : 0
      }
    }
  }
  return snapped
}

type ContourEdge = 'top' | 'right' | 'bottom' | 'left'

/** Pares de arestas cortadas por caso do marching squares (cantos: sup. esq. 8, sup. dir. 4, inf. dir. 2, inf. esq. 1). */
const CONTOUR_CASES: Record<number, ContourEdge[][]> = {
  1: [['left', 'bottom']],
  2: [['bottom', 'right']],
  3: [['left', 'right']],
  4: [['top', 'right']],
  6: [['top', 'bottom']],
  7: [['top', 'left']],
  8: [['top', 'left']],
  9: [['top', 'bottom']],
  11: [['top', 'right']],
  12: [['left', 'right']],
  13: [['bottom', 'right']],
  14: [['left', 'bottom']],
}

/**
 * Contorno das letras pelo marching squares sobre a cobertura das células: segmentos soltos
 * [x1, y1, x2, y2, ...] em unidades de célula (centro da célula em coluna + 0,5). A grade ganha uma
 * moldura vazia, então a borda fecha mesmo com a letra encostada no limite.
 */
export const composeContourSegments = (alpha: Float32Array, columns: number, rows: number, threshold: number): Float32Array => {
  const getAlpha = (column: number, row: number) =>
    column < 0 || row < 0 || column >= columns || row >= rows ? 0 : alpha[row * columns + column]!
  const getCrossing = (from: number, to: number) => (Math.abs(to - from) < 1e-6 ? 0.5 : clamp((threshold - from) / (to - from), 0, 1))
  const segments: number[] = []
  for (let row = -1; row < rows; row++) {
    for (let column = -1; column < columns; column++) {
      const topLeft = getAlpha(column, row)
      const topRight = getAlpha(column + 1, row)
      const bottomRight = getAlpha(column + 1, row + 1)
      const bottomLeft = getAlpha(column, row + 1)
      const caseIndex = (topLeft >= threshold ? 8 : 0) | (topRight >= threshold ? 4 : 0) | (bottomRight >= threshold ? 2 : 0) | (bottomLeft >= threshold ? 1 : 0)
      if (caseIndex === 0 || caseIndex === 15) continue
      const left = column + 0.5
      const top = row + 0.5
      const points: Record<ContourEdge, [number, number]> = {
        top: [left + getCrossing(topLeft, topRight), top],
        right: [left + 1, top + getCrossing(topRight, bottomRight)],
        bottom: [left + getCrossing(bottomLeft, bottomRight), top + 1],
        left: [left, top + getCrossing(topLeft, bottomLeft)],
      }
      let pairs = CONTOUR_CASES[caseIndex]
      if (!pairs) {
        // Sela: o centro da casa decide se os dois cantos com tinta se ligam ou ficam separados.
        const isCenterInside = (topLeft + topRight + bottomRight + bottomLeft) / 4 >= threshold
        const isMainDiagonal = caseIndex === 10
        pairs = isMainDiagonal === isCenterInside
          ? [['top', 'right'], ['left', 'bottom']]
          : [['top', 'left'], ['bottom', 'right']]
      }
      for (const [from, to] of pairs) segments.push(...points[from!], ...points[to!])
    }
  }
  return Float32Array.from(segments)
}

interface GridState {
  columns: number
  rows: number
  cellSize: number
  originY: number
  alpha: Float32Array
  bevelX: Float32Array
  bevelY: Float32Array
  worldX: Float32Array
  worldY: Float32Array
  luminance: Float32Array
  /** Índices das células com tinta, para simular e desenhar só onde há letra. */
  activeCells: Int32Array
  seed: Float32Array
  offsetX: Float32Array
  offsetY: Float32Array
  velocityX: Float32Array
  velocityY: Float32Array
  /** Placa escura sob as letras e contorno fixo, desenhados só no celular. */
  plate: Path2D
  outline: Path2D
}

interface WordmarkRendererOptions {
  canvas: HTMLCanvasElement
  host: HTMLElement
  field: WordmarkField
  isReduced: boolean
}

export const createWordmarkRenderer = ({ canvas, host, field, isReduced: initialReduced }: WordmarkRendererOptions) => {
  const context = canvas.getContext('2d')!
  const narrowQuery = matchMedia(NARROW_QUERY)
  let isReduced = initialReduced
  let isVisible = !document.hidden
  let isIntersecting = true
  let isDestroyed = false

  let width = 0
  let height = 0
  let grid: GridState | undefined

  // Cursor em px CSS relativos ao canto superior esquerdo do letreiro e velocidade suavizada.
  let hasPointer = false
  let pointerLocalX = -1e4
  let pointerLocalY = -1e4
  let pointerVelocityX = 0
  let pointerVelocityY = 0
  let pointerTargetTiltX = 0
  let pointerTargetTiltY = 0
  let pointerCurrentTiltX = 0
  let pointerCurrentTiltY = 0
  let lastPointerMoveTime = -Infinity

  let frame = 0
  const startTime = performance.now()
  let lastRenderTime = 0

  const buildGrid = (nextWidth: number, nextHeight: number) => {
    // Mantém a proporção real da Geist Mono sem esticar as letras para dentro da caixa do fallback.
    const fitScale = Math.min(nextWidth / Math.max(1, field.width), nextHeight / Math.max(1, field.height))
    const drawWidth = Math.max(1, field.width * fitScale)
    const targetCellSize = clamp(drawWidth / TARGET_COLUMNS, MIN_CELL_PX, MAX_CELL_PX)
    const layout = composeGridLayout(field, targetCellSize / fitScale)
    const { columns, rows, originX, cellWidth, cellHeight, rowCenters, capRowMask } = layout
    // Arredondar as colunas por letra pode render uma ou duas colunas a mais: a célula encolhe para caber na caixa.
    const cellSize = Math.min(targetCellSize, nextWidth / columns, nextHeight / rows)
    const originY = Math.max(0, nextHeight - rows * cellSize)
    const total = columns * rows

    const alpha = new Float32Array(total)
    const bevelX = new Float32Array(total)
    const bevelY = new Float32Array(total)
    const worldX = new Float32Array(total)
    const worldY = new Float32Array(total)
    const luminance = new Float32Array(total)
    const activeList: number[] = []
    const worldScale = WORLD_WIDTH / columns

    const getCellU = (column: number) => (originX + (column + 0.5) * cellWidth) / field.width
    const getCellV = (row: number) => rowCenters[row]! / field.height
    // Cobertura exata de cada célula: bordas suaves, sem serrilhado nas diagonais e iguais dos dois lados da letra.
    const cellCoverage = new Float32Array(total)
    for (let row = 0; row < rows; row++) {
      if (!capRowMask[row]) continue
      const top = rowCenters[row]! - cellHeight / 2
      for (let column = 0; column < columns; column++) {
        const left = originX + column * cellWidth
        cellCoverage[row * columns + column] = getFieldCoverage(field.inkIntegral, left, top, left + cellWidth, top + cellHeight)
      }
    }
    const coverage = snapStraightEdges(squareRectangleCorners(cellCoverage, columns, rows), columns, rows)

    for (let row = 0; row < rows; row++) {
      const v = getCellV(row)
      const cellWorldY = (rows * 0.5 - (row + 0.5)) * worldScale
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column
        const u = getCellU(column)
        const solidAlpha = smoothstep(0.18, 0.62, coverage[index]!)
        alpha[index] = solidAlpha
        worldX[index] = (column + 0.5 - columns * 0.5) * worldScale
        worldY[index] = cellWorldY
        if (solidAlpha > 0.08) {
          bevelX[index] = sampleField(field.bevelX, field.width, field.height, u, v)
          bevelY[index] = sampleField(field.bevelY, field.width, field.height, u, v)
          activeList.push(index)
        }
      }
    }

    const activeCount = activeList.length
    const activeCells = Int32Array.from(activeList)
    const seed = new Float32Array(activeCount)
    for (let activeIndex = 0; activeIndex < activeCount; activeIndex++) {
      const cellIndex = activeCells[activeIndex]!
      seed[activeIndex] = getCellHash(cellIndex % columns, Math.floor(cellIndex / columns))
    }

    // Placa e contorno ficam parados (no celular não há sopro do cursor) e saem prontos da grade.
    const padding = WORDMARK_SCATTER_PADDING_PX
    const plate = new Path2D()
    for (let index = 0; index < total; index++) {
      if (alpha[index]! < OUTLINE_THRESHOLD) continue
      plate.rect(padding + (index % columns) * cellSize, padding + originY + Math.floor(index / columns) * cellSize, cellSize, cellSize)
    }
    const outline = new Path2D()
    const segments = composeContourSegments(alpha, columns, rows, OUTLINE_THRESHOLD)
    for (let index = 0; index < segments.length; index += 4) {
      outline.moveTo(padding + segments[index]! * cellSize, padding + originY + segments[index + 1]! * cellSize)
      outline.lineTo(padding + segments[index + 2]! * cellSize, padding + originY + segments[index + 3]! * cellSize)
    }

    grid = {
      plate,
      outline,
      columns,
      rows,
      cellSize,
      originY,
      alpha,
      bevelX,
      bevelY,
      worldX,
      worldY,
      luminance,
      activeCells,
      seed,
      offsetX: new Float32Array(activeCount),
      offsetY: new Float32Array(activeCount),
      velocityX: new Float32Array(activeCount),
      velocityY: new Float32Array(activeCount),
    }
  }

  const stepScatter = (currentGrid: GridState, deltaSeconds: number, timeSeconds: number) => {
    const step = Math.min(MAX_STEP_SECONDS, Math.max(0, deltaSeconds))
    if (!step) return
    const { columns, cellSize, originY, activeCells, seed, offsetX, offsetY, velocityX, velocityY } = currentGrid
    const pointerSpeed = Math.hypot(pointerVelocityX, pointerVelocityY)
    const hasPush = hasPointer && pointerSpeed > 1
    const baseOmega = (Math.PI * 2) / SCATTER_RETURN_SECONDS
    const maxOffset = WORDMARK_SCATTER_PADDING_PX * 0.85

    for (let activeIndex = 0; activeIndex < activeCells.length; activeIndex++) {
      const cellIndex = activeCells[activeIndex]!
      let currentOffsetX = offsetX[activeIndex]!
      let currentOffsetY = offsetY[activeIndex]!
      let currentVelocityX = velocityX[activeIndex]!
      let currentVelocityY = velocityY[activeIndex]!

      const homeX = (cellIndex % columns + 0.5) * cellSize
      const homeY = originY + (Math.floor(cellIndex / columns) + 0.5) * cellSize
      const positionX = homeX + currentOffsetX
      const positionY = homeY + currentOffsetY

      const isIdle = !hasPush && Math.abs(currentOffsetX) < 0.02 && Math.abs(currentOffsetY) < 0.02
        && Math.abs(currentVelocityX) < 0.05 && Math.abs(currentVelocityY) < 0.05
      if (isIdle) {
        offsetX[activeIndex] = 0
        offsetY[activeIndex] = 0
        velocityX[activeIndex] = 0
        velocityY[activeIndex] = 0
        continue
      }

      const grainSeed = seed[activeIndex]!
      if (hasPush) {
        const fromPointerX = positionX - pointerLocalX
        const fromPointerY = positionY - pointerLocalY
        const reach = Math.hypot(fromPointerX, fromPointerY)
        if (reach < SCATTER_RADIUS_PX) {
          const linear = 1 - smoothstep(0, SCATTER_RADIUS_PX, reach)
          const falloff = linear * linear
          const outwardX = reach > 0.001 ? fromPointerX / reach : 0
          const outwardY = reach > 0.001 ? fromPointerY / reach : 0
          const share = 0.55 + 0.9 * grainSeed
          currentVelocityX += (pointerVelocityX * share + outwardX * pointerSpeed * 0.45) * falloff * SCATTER_STRENGTH * step
          currentVelocityY += (pointerVelocityY * share + outwardY * pointerSpeed * 0.45) * falloff * SCATTER_STRENGTH * step
        }
      }

      // Redemoinho pelo ruído e volta elástica quase crítica (SCATTER_SIMULATION_FRAGMENT).
      const speed = Math.hypot(currentVelocityX, currentVelocityY)
      if (speed > 0.1) {
        const turn = (sampleNoise(positionX * 0.012 + timeSeconds * 0.4, positionY * 0.012 + timeSeconds * 0.4) - 0.5) * Math.PI * 2
        currentVelocityX += Math.cos(turn) * speed * 0.9 * step
        currentVelocityY += Math.sin(turn) * speed * 0.9 * step
      }

      const omega = baseOmega * (0.7 + 0.6 * grainSeed)
      currentVelocityX += (-omega * omega * currentOffsetX - 1.7 * omega * currentVelocityX) * step
      currentVelocityY += (-omega * omega * currentOffsetY - 1.7 * omega * currentVelocityY) * step
      currentOffsetX += currentVelocityX * step
      currentOffsetY += currentVelocityY * step

      const displacement = Math.hypot(currentOffsetX, currentOffsetY)
      if (displacement > maxOffset) {
        const limit = maxOffset / displacement
        currentOffsetX *= limit
        currentOffsetY *= limit
      }

      offsetX[activeIndex] = currentOffsetX
      offsetY[activeIndex] = currentOffsetY
      velocityX[activeIndex] = currentVelocityX
      velocityY[activeIndex] = currentVelocityY
    }
  }

  const drawFrame = (now: number) => {
    if (!grid || !width || !height) return
    const isAnimated = !isReduced
    const timeSeconds = isAnimated ? (now - startTime) / 1000 : 0
    const deltaSeconds = lastRenderTime ? Math.min(0.1, (now - lastRenderTime) / 1000) : 0
    lastRenderTime = now

    // Inclinação suave do reflexo na direção do cursor e amortecimento do sopro quando ele para.
    const goalTiltX = isAnimated && hasPointer ? pointerTargetTiltX : 0
    const goalTiltY = isAnimated && hasPointer ? pointerTargetTiltY : 0
    const follow = 1 - Math.exp(-deltaSeconds * POINTER_FOLLOW_RATE)
    pointerCurrentTiltX += (goalTiltX - pointerCurrentTiltX) * follow
    pointerCurrentTiltY += (goalTiltY - pointerCurrentTiltY) * follow
    if (now - lastPointerMoveTime > 40) {
      const decay = Math.exp(-deltaSeconds * POINTER_VELOCITY_DECAY)
      pointerVelocityX *= decay
      pointerVelocityY *= decay
    }

    if (isAnimated) stepScatter(grid, deltaSeconds, timeSeconds)

    const { columns, rows, cellSize, originY, alpha, bevelX, bevelY, worldX, worldY, luminance, activeCells, offsetX, offsetY, velocityX, velocityY } = grid
    const tiltNormalX = pointerCurrentTiltX * POINTER_TILT_X
    const tiltNormalY = -pointerCurrentTiltY * POINTER_TILT_Y

    // Passo 1: avalia a luminância do cromo líquido em cada célula com tinta (fora das letras fica 0).
    luminance.fill(0)
    for (let activeIndex = 0; activeIndex < activeCells.length; activeIndex++) {
      const cellIndex = activeCells[activeIndex]!
      const wave = evaluateLiquidWave(worldX[cellIndex]!, worldY[cellIndex]!, timeSeconds)
      const rawNormalX = -wave.gradientX * WAVE_NORMAL_STRENGTH + bevelX[cellIndex]! * BEVEL_NORMAL_STRENGTH + tiltNormalX
      const rawNormalY = -wave.gradientY * WAVE_NORMAL_STRENGTH + bevelY[cellIndex]! * BEVEL_NORMAL_STRENGTH + tiltNormalY
      const normalLength = Math.hypot(rawNormalX, rawNormalY, 1)
      const chromeLuminance = evaluateChromeLuminance(rawNormalX / normalLength, rawNormalY / normalLength, 1 / normalLength)
      luminance[cellIndex] = chromeLuminance * alpha[cellIndex]!
    }

    // Passo 2: desenha cada glifo vetorial do prisma (ponto, traço direcional, + / x ou *).
    const padding = WORDMARK_SCATTER_PADDING_PX
    context.clearRect(0, 0, width + padding * 2, height + padding * 2)
    context.lineCap = 'round'
    const hasOutline = narrowQuery.matches
    if (hasOutline) {
      context.lineJoin = 'round'
      context.strokeStyle = HALO_COLOR
      context.lineWidth = cellSize * HALO_WIDTH_CELLS
      context.stroke(grid.outline)
      context.fillStyle = PLATE_COLOR
      context.fill(grid.plate)
    }

    for (let activeIndex = 0; activeIndex < activeCells.length; activeIndex++) {
      const cellIndex = activeCells[activeIndex]!
      const column = cellIndex % columns
      const row = Math.floor(cellIndex / columns)
      const cellLuminance = luminance[cellIndex]!
      const brightness = Math.sqrt(clamp(cellLuminance, 0, 1))
      const energy = smoothstep(0.04, 0.62, brightness)

      const leftLuminance = column > 0 ? luminance[cellIndex - 1]! : 0
      const rightLuminance = column + 1 < columns ? luminance[cellIndex + 1]! : 0
      const aboveLuminance = row > 0 ? luminance[cellIndex - columns]! : 0
      const belowLuminance = row + 1 < rows ? luminance[cellIndex + columns]! : 0
      const gradientX = rightLuminance - leftLuminance
      const gradientY = belowLuminance - aboveLuminance
      const gradientLength = Math.hypot(gradientX, gradientY)
      const flowX = gradientLength > 0.001 ? -gradientY / gradientLength : 0
      const flowY = gradientLength > 0.001 ? gradientX / gradientLength : 1

      const currentOffsetX = isAnimated ? offsetX[activeIndex]! : 0
      const currentOffsetY = isAnimated ? offsetY[activeIndex]! : 0
      const currentVelocityX = isAnimated ? velocityX[activeIndex]! : 0
      const currentVelocityY = isAnimated ? velocityY[activeIndex]! : 0
      const scatter = isAnimated
        ? clamp(Math.max(Math.hypot(currentOffsetX, currentOffsetY) / (cellSize * 4), Math.hypot(currentVelocityX, currentVelocityY) / (cellSize * 60)), 0, 1)
        : 0

      const centerX = padding + (column + 0.5) * cellSize + currentOffsetX
      const centerY = padding + originY + (row + 0.5) * cellSize + currentOffsetY
      const glyph = getPrismGlyphSpec(brightness, energy, flowX, flowY)
      const strokeColor = getPrismGlyphColor(energy, scatter, alpha[cellIndex]!)

      if (glyph.kind === 'dot') {
        context.fillStyle = strokeColor
        context.beginPath()
        context.arc(centerX, centerY, glyph.size * cellSize, 0, Math.PI * 2)
        context.fill()
        continue
      }

      const halfLength = 0.34 * cellSize
      const deltaX = glyph.directionX * halfLength
      const deltaY = glyph.directionY * halfLength
      context.strokeStyle = strokeColor
      context.lineWidth = glyph.size * cellSize
      context.beginPath()
      context.moveTo(centerX - deltaX, centerY - deltaY)
      context.lineTo(centerX + deltaX, centerY + deltaY)
      if (glyph.kind === 'cross' || glyph.kind === 'star') {
        context.moveTo(centerX + deltaY, centerY - deltaX)
        context.lineTo(centerX - deltaY, centerY + deltaX)
      }
      if (glyph.kind === 'star') {
        const diagonalHalf = 0.3 * cellSize
        const diagonalX = (glyph.directionX - glyph.directionY) * DIAGONAL_UNIT * diagonalHalf
        const diagonalY = (glyph.directionX + glyph.directionY) * DIAGONAL_UNIT * diagonalHalf
        context.moveTo(centerX - diagonalX, centerY - diagonalY)
        context.lineTo(centerX + diagonalX, centerY + diagonalY)
      }
      context.stroke()
    }

    if (hasOutline) {
      context.strokeStyle = OUTLINE_COLOR
      context.lineWidth = Math.max(MIN_OUTLINE_WIDTH_PX, cellSize * 0.22)
      context.stroke(grid.outline)
    }
  }

  const tick = (now: number) => {
    frame = 0
    if (isDestroyed || !isVisible || !isIntersecting) return
    drawFrame(now)
    if (!isReduced) frame = requestAnimationFrame(tick)
  }

  const requestNextFrame = () => {
    if (!frame && !isDestroyed && isVisible && isIntersecting) frame = requestAnimationFrame(tick)
  }

  const resize = (nextWidth: number, nextHeight: number) => {
    const safeWidth = Math.max(1, Math.round(nextWidth))
    const safeHeight = Math.max(1, Math.round(nextHeight))
    if (safeWidth === width && safeHeight === height && grid) return
    width = safeWidth
    height = safeHeight
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const canvasWidth = width + WORDMARK_SCATTER_PADDING_PX * 2
    const canvasHeight = height + WORDMARK_SCATTER_PADDING_PX * 2
    canvas.style.width = `${canvasWidth}px`
    canvas.style.height = `${canvasHeight}px`
    canvas.width = Math.ceil(canvasWidth * ratio)
    canvas.height = Math.ceil(canvasHeight * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    buildGrid(width, height)
    lastRenderTime = 0
    drawFrame(performance.now())
    if (!isReduced) requestNextFrame()
  }

  const setReduced = (nextReduced: boolean) => {
    isReduced = nextReduced
    if (isReduced) {
      cancelAnimationFrame(frame)
      frame = 0
      drawFrame(performance.now())
    }
    else {
      lastRenderTime = 0
      requestNextFrame()
    }
  }

  const handlePointerMove = (event: PointerEvent) => {
    if (isReduced || event.pointerType !== 'mouse' || !width || !height) return
    const bounds = host.getBoundingClientRect()
    const localX = event.clientX - bounds.left
    const localY = event.clientY - bounds.top
    const now = performance.now()
    const elapsedSeconds = (now - lastPointerMoveTime) / 1000
    if (hasPointer && elapsedSeconds > 0.001 && elapsedSeconds < 0.2) {
      const instantVelocityX = (localX - pointerLocalX) / elapsedSeconds
      const instantVelocityY = (localY - pointerLocalY) / elapsedSeconds
      pointerVelocityX += (instantVelocityX - pointerVelocityX) * 0.5
      pointerVelocityY += (instantVelocityY - pointerVelocityY) * 0.5
      const speed = Math.hypot(pointerVelocityX, pointerVelocityY)
      if (speed > MAX_POINTER_SPEED) {
        const scale = MAX_POINTER_SPEED / speed
        pointerVelocityX *= scale
        pointerVelocityY *= scale
      }
    }
    pointerLocalX = localX
    pointerLocalY = localY
    pointerTargetTiltX = clamp((event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1)
    pointerTargetTiltY = clamp(1 - (event.clientY / Math.max(1, window.innerHeight)) * 2, -1, 1)
    hasPointer = true
    lastPointerMoveTime = now
  }

  const handlePointerLeave = () => {
    hasPointer = false
    pointerVelocityX = 0
    pointerVelocityY = 0
  }

  const handleVisibility = () => {
    isVisible = !document.hidden
    if (isVisible) {
      lastRenderTime = 0
      requestNextFrame()
    }
    else {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  const intersectionObserver = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
        isIntersecting = entries.some(entry => entry.isIntersecting)
        if (isIntersecting) {
          lastRenderTime = 0
          requestNextFrame()
        }
        else {
          cancelAnimationFrame(frame)
          frame = 0
        }
      })
    : undefined
  intersectionObserver?.observe(host)

  // Girar o celular ou redimensionar a janela liga ou desliga a borda; com movimento reduzido não há
  // próximo quadro, então redesenha na hora.
  const handleNarrowChange = () => drawFrame(performance.now())
  narrowQuery.addEventListener('change', handleNarrowChange)
  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', handlePointerLeave)
  document.addEventListener('visibilitychange', handleVisibility)

  return {
    resize,
    setReduced,
    destroy() {
      isDestroyed = true
      cancelAnimationFrame(frame)
      frame = 0
      intersectionObserver?.disconnect()
      narrowQuery.removeEventListener('change', handleNarrowChange)
      window.removeEventListener('pointermove', handlePointerMove)
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
      document.removeEventListener('visibilitychange', handleVisibility)
    },
  }
}
