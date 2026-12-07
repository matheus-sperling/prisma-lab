// Letreiro "PRISMA / LAB" com o mesmo ASCII procedural e as mesmas ondas de metal líquido do prisma
// da landing (app/utils/prism-scene/engine.ts, shaders.ts e app/utils/candle-fabric/shader.ts).
// O texto em Geist Mono 800 vira uma máscara com chanfro suave; sobre ela correm as ondas líquidas
// que inclinam a normal do cromo e refletem as faixas de estúdio. Cada célula desenha o mesmo glifo
// vetorial do prisma (ponto nas sombras, traço seguindo os contornos, + / x e * nas altas luzes) e
// voa com o mesmo sopro do cursor, voltando ao lugar por mola.

const FONT_SIZE = 400
const LINE_HEIGHT = 0.96
const LETTER_SPACING_RATIO = -0.02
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
  /** Gradiente do chanfro para fora das bordas das letras (eixo X e eixo Y para cima). */
  bevelX: Float32Array
  bevelY: Float32Array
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

  highResolutionCanvas.width = fullWidth
  highResolutionCanvas.height = fullHeight
  context.font = font
  context.letterSpacing = `${LETTER_SPACING_RATIO * FONT_SIZE}px`
  context.fillStyle = '#fff'
  const baselineOffset = (lineHeight - ascent) / 2 + ascent
  context.fillText('PRISMA', paddingX, baselineOffset)
  context.fillText('LAB', paddingX, baselineOffset + lineHeight)

  const width = Math.max(1, Math.round(fullWidth * MASK_SCALE))
  const height = Math.max(1, Math.round(fullHeight * MASK_SCALE))
  const scaledCanvas = document.createElement('canvas')
  scaledCanvas.width = width
  scaledCanvas.height = height
  const scaledContext = scaledCanvas.getContext('2d', { willReadFrequently: true })!
  scaledContext.drawImage(highResolutionCanvas, 0, 0, width, height)
  const pixels = scaledContext.getImageData(0, 0, width, height).data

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

  return { width: cropWidth, height: cropHeight, alpha: croppedAlpha, bevelX, bevelY }
}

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
}

interface WordmarkRendererOptions {
  canvas: HTMLCanvasElement
  host: HTMLElement
  field: WordmarkField
  isReduced: boolean
}

export const createWordmarkRenderer = ({ canvas, host, field, isReduced: initialReduced }: WordmarkRendererOptions) => {
  const context = canvas.getContext('2d')!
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
    const drawHeight = Math.max(1, field.height * fitScale)
    const cellSize = clamp(drawWidth / TARGET_COLUMNS, MIN_CELL_PX, MAX_CELL_PX)
    const columns = Math.max(1, Math.round(drawWidth / cellSize))
    const rows = Math.max(1, Math.round(drawHeight / cellSize))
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

    for (let row = 0; row < rows; row++) {
      const v = (row + 0.5) / rows
      const cellWorldY = (rows * 0.5 - (row + 0.5)) * worldScale
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column
        const u = (column + 0.5) / columns
        // Amostragem 2×2 dentro da célula para bordas suaves e sem serrilhado nas diagonais de M, A, R, S.
        const stepU = 0.25 / columns
        const stepV = 0.25 / rows
        const sampledAlpha = 0.25 * (
          sampleField(field.alpha, field.width, field.height, u - stepU, v - stepV)
          + sampleField(field.alpha, field.width, field.height, u + stepU, v - stepV)
          + sampleField(field.alpha, field.width, field.height, u - stepU, v + stepV)
          + sampleField(field.alpha, field.width, field.height, u + stepU, v + stepV)
        )
        const solidAlpha = smoothstep(0.18, 0.62, sampledAlpha)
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

    grid = {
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
      window.removeEventListener('pointermove', handlePointerMove)
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
      document.removeEventListener('visibilitychange', handleVisibility)
    },
  }
}
