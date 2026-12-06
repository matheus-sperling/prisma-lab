// Letreiro "PRISMA / LAB" em ASCII desenhado num canvas. O texto em Geist Mono 800 é recortado por
// uma grade de pontos de LED (0,1em), e cada ponto ocupa 6 colunas × 4 linhas de caracteres. O
// caractere de cada célula sai de quanto ela está acesa e de onde está a tinta (em cima, embaixo),
// então as bolinhas ficam redondas. Perto do mouse os pontos incham, acendem e se abrem no espectro,
// como a luz passando pelo prisma da cena.

const FONT_SIZE = 400
const LINE_HEIGHT = 0.9
const PITCH = FONT_SIZE * 0.1
const COLUMNS_PER_DOT = 6
const ROWS_PER_DOT = 4
const CELL_WIDTH = PITCH / COLUMNS_PER_DOT
const CELL_HEIGHT = PITCH / ROWS_PER_DOT
/** Amostras por célula em cada eixo (4 × 4 = 16). */
const SAMPLES = 4
const BASE_RADIUS = PITCH * 0.3
const MAX_SWELL = 0.55
/** Raio de alcance do mouse, em pontos do letreiro. */
const HOVER_RADIUS_DOTS = 6.5
const HOVER_RADIUS = HOVER_RADIUS_DOTS * PITCH
const SPECTRUM_STRENGTH = 0.75
const SCRAMBLE_CHANCE = 0.05

const DENSE_RAMP = ':;=+*xoO#%@'
const SCRAMBLE_GLYPHS = '01<>/\\|+*x#%@'

/** Escolhe o caractere pela intensidade da célula e pela metade (de cima ou de baixo) em que está a tinta. */
export const getGlyph = (top: number, bottom: number) => {
  const value = (top + bottom) / 2
  if (value < 0.05) return ' '
  if (value < 0.32) {
    if (bottom > top * 1.8) return value < 0.16 ? '.' : ','
    if (top > bottom * 1.8) return value < 0.16 ? '\'' : '"'
    return value < 0.16 ? '-' : '~'
  }
  const index = Math.min(DENSE_RAMP.length - 1, Math.floor((value - 0.32) / 0.68 * DENSE_RAMP.length))
  return DENSE_RAMP[index]!
}

type WordmarkField = {
  columns: number
  rows: number
  /** Tinta do texto em cada amostra (0 a 1). */
  ink: Float32Array
  /** Distância de cada amostra ao centro do ponto de LED mais próximo. */
  distance: Float32Array
}

/** Renderiza o texto e calcula, para cada amostra de cada célula, a tinta e a distância ao ponto mais próximo. */
export const composeWordmarkField = (fontFamily: string): WordmarkField => {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const font = `800 ${FONT_SIZE}px ${fontFamily}`
  context.font = font
  context.letterSpacing = `${-0.02 * FONT_SIZE}px`
  const width = Math.ceil(context.measureText('PRISMA').width + PITCH)
  const columns = Math.ceil(width / CELL_WIDTH)
  const rows = Math.ceil((FONT_SIZE * LINE_HEIGHT * 2) / CELL_HEIGHT)
  canvas.width = Math.ceil(columns * CELL_WIDTH)
  canvas.height = Math.ceil(rows * CELL_HEIGHT)
  context.font = font
  context.letterSpacing = `${-0.02 * FONT_SIZE}px`
  context.fillStyle = '#fff'
  const ascent = context.measureText('P').actualBoundingBoxAscent
  const lineHeight = FONT_SIZE * LINE_HEIGHT
  // O texto começa na borda da grade, como no letreiro em CSS (o fundo de pontos começa no canto do título).
  ;['PRISMA', 'LAB'].forEach((line, index) => context.fillText(line, 0, (lineHeight - ascent) / 2 + ascent + index * lineHeight))
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data

  const sampleCount = SAMPLES * SAMPLES
  const ink = new Float32Array(columns * rows * sampleCount)
  const distance = new Float32Array(columns * rows * sampleCount)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const base = (row * columns + column) * sampleCount
      for (let sampleY = 0; sampleY < SAMPLES; sampleY++) {
        for (let sampleX = 0; sampleX < SAMPLES; sampleX++) {
          const x = (column + (sampleX + 0.5) / SAMPLES) * CELL_WIDTH
          const y = (row + (sampleY + 0.5) / SAMPLES) * CELL_HEIGHT
          const offsetX = (x % PITCH) - PITCH / 2
          const offsetY = (y % PITCH) - PITCH / 2
          const index = base + sampleY * SAMPLES + sampleX
          distance[index] = Math.hypot(offsetX, offsetY)
          ink[index] = pixels[(Math.min(canvas.height - 1, Math.floor(y)) * canvas.width + Math.floor(x)) * 4]! / 255
        }
      }
    }
  }
  return { columns, rows, ink, distance }
}

/** Calcula a tinta de cima e de baixo de uma célula para um raio de ponto. */
const getCellInk = (field: WordmarkField, cell: number, radius: number) => {
  const sampleCount = SAMPLES * SAMPLES
  const base = cell * sampleCount
  let top = 0
  let bottom = 0
  for (let sample = 0; sample < sampleCount; sample++) {
    const dot = Math.min(1, Math.max(0, radius + 0.5 - field.distance[base + sample]!))
    const lit = dot * field.ink[base + sample]!
    if (sample < sampleCount / 2) top += lit
    else bottom += lit
  }
  return { top: top / (sampleCount / 2), bottom: bottom / (sampleCount / 2) }
}

/** Monta o letreiro em texto puro (para o HTML do servidor e para quem não tem JavaScript). */
export const composeWordmarkText = (field: WordmarkField) => {
  const lines: string[] = []
  for (let row = 0; row < field.rows; row++) {
    let line = ''
    for (let column = 0; column < field.columns; column++) {
      const { top, bottom } = getCellInk(field, row * field.columns + column, BASE_RADIUS)
      line += getGlyph(top, bottom)
    }
    lines.push(line.trimEnd())
  }
  return lines.join('\n')
}

type Rgb = [number, number, number]

/** Lê "rgb(r, g, b)" (a cor calculada pelo navegador); qualquer outra coisa vira branco. */
const parseRgb = (color: string): Rgb => {
  const channels = color.match(/[\d.]+/g)?.map(Number)
  return channels && channels.length >= 3 ? [channels[0]!, channels[1]!, channels[2]!] : [255, 255, 255]
}

/** Cor do espectro para uma volta de 0 a 1 (vermelho, amarelo, verde, ciano, azul, violeta). */
const getSpectrumRgb = (turn: number): Rgb => {
  const hue = ((turn % 1) + 1) % 1 * 6
  const channel = (offset: number) => {
    const k = (offset + hue) % 6
    return 255 * (1 - 0.75 * Math.max(0, Math.min(k, 4 - k, 1)))
  }
  return [channel(5), channel(3), channel(1)]
}

const mixColor = (from: Rgb, to: Rgb, amount: number) =>
  `rgb(${from.map((value, index) => Math.round(value + (to[index]! - value) * amount)).join(',')})`

type RendererOptions = {
  canvas: HTMLCanvasElement
  field: WordmarkField
  fontFamily: string
  color: string
  isReduced: boolean
}

export const createWordmarkRenderer = ({ canvas, field, fontFamily, color, isReduced }: RendererOptions) => {
  const context = canvas.getContext('2d')!
  const baseGlyphs: string[] = []
  for (let cell = 0; cell < field.columns * field.rows; cell++) {
    const { top, bottom } = getCellInk(field, cell, BASE_RADIUS)
    baseGlyphs.push(getGlyph(top, bottom))
  }
  const scrambled = new Map<number, string>()
  const baseRgb = parseRgb(color)

  let fontSize = 0
  let advance = 0
  let lineStep = 0
  // Mouse em coordenadas do letreiro (as mesmas da grade de pontos) e força do efeito, ambos suavizados.
  const pointer = { x: -1e4, y: -1e4, targetX: -1e4, targetY: -1e4 }
  let strength = 0
  let targetStrength = 0
  let frame = 0
  let lastTime = 0
  let isAnimating = false

  const resize = (nextFontSize: number) => {
    fontSize = nextFontSize
    context.font = `600 ${fontSize}px ${fontFamily}`
    advance = context.measureText('@').width
    lineStep = advance * (CELL_HEIGHT / CELL_WIDTH)
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const width = advance * field.columns
    const height = lineStep * field.rows
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    canvas.width = Math.ceil(width * ratio)
    canvas.height = Math.ceil(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.font = `600 ${fontSize}px ${fontFamily}`
    context.textBaseline = 'middle'
    drawRest()
    draw(performance.now())
  }

  /** Camada parada: o letreiro sem efeito, desenhado uma vez a cada redimensionamento. */
  const restLayer = document.createElement('canvas')
  const restContext = restLayer.getContext('2d')!

  const drawRest = () => {
    restLayer.width = canvas.width
    restLayer.height = canvas.height
    restContext.setTransform(context.getTransform())
    restContext.font = context.font
    restContext.textBaseline = 'middle'
    restContext.fillStyle = color
    for (let row = 0; row < field.rows; row++) {
      for (let column = 0; column < field.columns; column++) {
        const glyph = baseGlyphs[row * field.columns + column]!
        if (glyph !== ' ') restContext.fillText(glyph, column * advance, (row + 0.5) * lineStep)
      }
    }
  }

  const draw = (time: number) => {
    context.save()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(restLayer, 0, 0)
    context.restore()
    if (strength < 0.002) return
    // Só a região em volta do mouse é redesenhada célula a célula.
    const firstColumn = Math.max(0, Math.floor((pointer.x - HOVER_RADIUS) / CELL_WIDTH))
    const lastColumn = Math.min(field.columns - 1, Math.ceil((pointer.x + HOVER_RADIUS) / CELL_WIDTH))
    const firstRow = Math.max(0, Math.floor((pointer.y - HOVER_RADIUS) / CELL_HEIGHT))
    const lastRow = Math.min(field.rows - 1, Math.ceil((pointer.y + HOVER_RADIUS) / CELL_HEIGHT))
    if (firstColumn > lastColumn || firstRow > lastRow) return
    context.clearRect(firstColumn * advance, firstRow * lineStep, (lastColumn - firstColumn + 1) * advance, (lastRow - firstRow + 1) * lineStep)
    for (let row = firstRow; row <= lastRow; row++) {
      const y = (row + 0.5) * lineStep
      const cellY = (row + 0.5) * CELL_HEIGHT
      for (let column = firstColumn; column <= lastColumn; column++) {
        const cell = row * field.columns + column
        const cellX = (column + 0.5) * CELL_WIDTH
        const distance = Math.hypot(cellX - pointer.x, cellY - pointer.y)
        const falloff = distance < HOVER_RADIUS ? (1 - distance / HOVER_RADIUS) ** 2 * strength : 0
        let glyph = baseGlyphs[cell]!
        if (falloff < 0.01) {
          scrambled.delete(cell)
          if (glyph === ' ') continue
          context.fillStyle = color
          context.fillText(glyph, column * advance, y)
          continue
        }
        const { top, bottom } = getCellInk(field, cell, BASE_RADIUS * (1 + MAX_SWELL * falloff))
        glyph = getGlyph(top, bottom)
        if (glyph === ' ') continue
        if (Math.random() < SCRAMBLE_CHANCE * falloff) scrambled.set(cell, SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)]!)
        else if (Math.random() < 0.2) scrambled.delete(cell)
        glyph = scrambled.get(cell) ?? glyph
        // O espectro gira em volta do mouse, abrindo do centro para a borda.
        const angle = Math.atan2(cellY - pointer.y, cellX - pointer.x)
        const hue = angle / (Math.PI * 2) + time * 0.00008
        context.fillStyle = mixColor(baseRgb, getSpectrumRgb(hue), Math.min(1, falloff * SPECTRUM_STRENGTH * 1.6))
        context.fillText(glyph, column * advance, y)
      }
    }
  }

  const tick = (time: number) => {
    const elapsed = Math.min(64, time - (lastTime || time))
    lastTime = time
    // Seguimento com amortecimento: rápido o bastante para parecer preso ao mouse, sem tremer.
    const follow = 1 - Math.exp(-elapsed / 60)
    pointer.x += (pointer.targetX - pointer.x) * follow
    pointer.y += (pointer.targetY - pointer.y) * follow
    // Acende em ~150 ms e apaga em ~400 ms.
    const rate = targetStrength > strength ? 150 : 400
    strength += (targetStrength - strength) * (1 - Math.exp(-elapsed / rate))
    draw(time)
    const isSettled = targetStrength === 0 && strength < 0.002
    if (isSettled) {
      strength = 0
      scrambled.clear()
      draw(time)
      isAnimating = false
      lastTime = 0
      return
    }
    frame = requestAnimationFrame(tick)
  }

  const start = () => {
    if (isAnimating) return
    isAnimating = true
    frame = requestAnimationFrame(tick)
  }

  const handlePointerMove = (event: PointerEvent) => {
    if (isReduced || !advance) return
    const bounds = canvas.getBoundingClientRect()
    const scale = CELL_WIDTH / advance
    const x = (event.clientX - bounds.left) * scale
    const y = (event.clientY - bounds.top) * scale
    const margin = HOVER_RADIUS * 0.6
    const isNear = x > -margin && y > -margin && x < field.columns * CELL_WIDTH + margin && y < field.rows * CELL_HEIGHT + margin
    if (isNear && targetStrength === 0) {
      // Entra a partir de onde o mouse está, sem atravessar o letreiro.
      pointer.x = x
      pointer.y = y
    }
    pointer.targetX = x
    pointer.targetY = y
    const nextStrength = isNear ? 1 : 0
    if (nextStrength !== targetStrength || isNear) {
      targetStrength = nextStrength
      start()
    }
  }

  const handlePointerLeave = () => {
    targetStrength = 0
    start()
  }

  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', handlePointerLeave)

  return {
    resize,
    destroy() {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', handlePointerMove)
      document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
    },
  }
}
