// Desenho dos três prismas do loading, símbolo por símbolo, direto nos pixels de um canvas 2D. Sem
// WebGL de propósito: enquanto um shader da cena compila, o Firefox segura todo WebGL da página.
// Roda num worker (loader.worker.ts), para nada do que a página faz ao abrir segurar o movimento.
// Os glifos seguem as regras e as cores do shader da cena (ASCII_PARTICLE_VERTEX e glyphCoverage).
import { CHROME_LOOP_SECONDS, createChromeField, getCellFloor, getFlowAngle, getGlyphEnergy, getGlyphStage, getLoaderLight, getPieceCells } from './loader-glyphs'
import { LOADER_JOIN, LOADER_JOIN_SECONDS, LOADER_PIECES, composeGlyphRoutes, createChromeSampler, getGlyphProgress, getHoldCenter, getJoinDelay, getRevealProgress, getSymbolFade, type LoaderChrome, type LoaderLayout } from './prism-loader'

/** Posições de cada carimbo dentro do pixel, por eixo: sem elas o voo andaria de pixel em pixel. */
const SUBPIXELS = 4
const DOT_SIZES = 10
const ANGLES = 4
/** Traço, + (ou ×) e *, cada um nas quatro direções. */
const STROKE_KINDS = 3
/** Quanto o prisma flutua na espera, em prismas grandes, e quanto leva cada volta. */
const FLOAT = { reach: 0.011, seconds: 3.4 } as const
/** Curva do voo: quanto o caminho se afasta da reta, em partes do comprimento dele. */
const SWIRL = 0.42

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const mix = (from: number, to: number, ratio: number) => from + (to - from) * ratio
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value))
/** Gira de um traço a outro pelo lado mais curto: um traço é o mesmo de ponta-cabeça. */
const mixAngle = (from: number, to: number, ratio: number) => {
  const turn = (to - from) / Math.PI
  return from + (turn - Math.round(turn)) * Math.PI * ratio
}

/** Distância de um ponto a um traço centrado na origem, de meia largura `half`. */
function getStrokeDistance(x: number, y: number, angle: number, half: number) {
  const along = Math.max(-half, Math.min(half, x * Math.cos(angle) + y * Math.sin(angle)))
  return Math.hypot(x - along * Math.cos(angle), y - along * Math.sin(angle))
}

/** Todos os glifos prontos para carimbar: cobertura de 0 a 255 por pixel, em cada fração de pixel. */
function createStamps(cell: number) {
  const size = Math.ceil(cell) + 2
  const count = (DOT_SIZES + STROKE_KINDS * ANGLES) * SUBPIXELS * SUBPIXELS
  const coverage = new Uint8Array(count * size * size)
  const softness = 1.2 / cell
  const getEdge = (distance: number, width: number, blur: number) => {
    const ratio = clamp((distance - width + blur) / (2 * blur))
    return 1 - ratio * ratio * (3 - 2 * ratio)
  }
  let offset = 0
  for (let shape = 0; shape < DOT_SIZES + STROKE_KINDS * ANGLES; shape++) {
    const kind = Math.floor((shape - DOT_SIZES) / ANGLES)
    const angle = (shape - DOT_SIZES) % ANGLES * Math.PI / 4
    for (let shift = 0; shift < SUBPIXELS * SUBPIXELS; shift++) {
      const centerX = size / 2 + (shift % SUBPIXELS) / SUBPIXELS - 0.5
      const centerY = size / 2 + Math.floor(shift / SUBPIXELS) / SUBPIXELS - 0.5
      for (let pixel = 0; pixel < size * size; pixel++) {
        const x = (pixel % size + 0.5 - centerX) / cell
        const y = (Math.floor(pixel / size) + 0.5 - centerY) / cell
        let value: number
        if (shape < DOT_SIZES) value = getEdge(Math.hypot(x, y), getDotRadius(shape), softness)
        else {
          let distance = getStrokeDistance(x, y, angle, 0.36)
          if (kind > 0) distance = Math.min(distance, getStrokeDistance(x, y, angle + Math.PI / 2, 0.36))
          if (kind > 1) distance = Math.min(distance, getStrokeDistance(x, y, angle + Math.PI / 4, 0.3))
          value = getEdge(distance, 0.055 + 0.03 * [0.45, 0.65, 0.95][kind]!, softness)
        }
        coverage[offset++] = Math.round(value * 255)
      }
    }
  }
  return { size, coverage }
}
const DOT_RADIUS_MIN = 0.07
const DOT_RADIUS_SPAN = 0.17
const getDotRadius = (shape: number) => DOT_RADIUS_MIN + DOT_RADIUS_SPAN * shape / (DOT_SIZES - 1)

export interface LoaderRenderer {
  /** Desenha o instante `time` (segundos desde o começo); `joinTime` conta desde a união, ou é null; `chrome` é o cromo da cena nela. */
  draw: (time: number, joinTime: number | null, revealTime: number, chrome?: LoaderChrome) => void
}

/** Retângulo do canvas dentro do buffer da cena, em px dele: só a área por onde os símbolos passam. */
export function getLoaderBounds(layout: LoaderLayout) {
  const pieceHeight = layout.unit * layout.hold.scale / 2
  const margin = Math.ceil(layout.cell * 3 + layout.unit * 0.06)
  const centers = LOADER_PIECES.map((_, index) => getHoldCenter(index, layout))
  const left = Math.max(0, Math.floor(centers[1]!.x - pieceHeight / Math.sqrt(3) - margin))
  const top = Math.max(0, Math.floor(centers[0]!.y - pieceHeight * 2 / 3 - margin))
  const right = Math.min(layout.width, Math.ceil(centers[2]!.x + pieceHeight / Math.sqrt(3) + margin))
  const bottom = Math.min(layout.height, Math.ceil(Math.max(centers[1]!.y + pieceHeight / 3, layout.centerY + layout.unit / 3) + margin))
  return { left, top, width: right - left, height: bottom - top }
}

type Context2d = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

export function createLoaderRenderer(context: Context2d, layout: LoaderLayout): LoaderRenderer {
  const { cell, unit, centerX, centerY, hold } = layout
  const bounds = getLoaderBounds(layout)
  context.canvas.width = bounds.width
  context.canvas.height = bounds.height
  const image = context.createImageData(bounds.width, bounds.height)
  const pixels = new Uint32Array(image.data.buffer)
  const { size, coverage } = createStamps(cell)
  const pieceHeight = unit * hold.scale / 2
  const cells = getPieceCells(pieceHeight / cell)
  const centers = LOADER_PIECES.map((_, index) => getHoldCenter(index, layout))
  const routes = composeGlyphRoutes(layout).map((route, index) => {
    const random = Math.abs(Math.sin(index * 12.9898 + route.piece * 78.233) * 43758.5453) % 1
    const localX = (route.toX - centerX) / unit
    const localY = (route.toY - centerY) / unit
    return { ...route, delay: getJoinDelay(localX, localY), jitter: random * LOADER_JOIN.jitter, swirl: SWIRL * (0.8 + 0.4 * random) }
  })
  /** Na espera, um símbolo por célula de origem. */
  const heldRoutes = routes.filter(route => route.startAlpha === 1)
  /** O cromo inventado, no prisma grande: o mesmo das peças, por ponto do buffer. */
  const createSettledField = (time: number, light: number) => {
    const field = createChromeField(time, light)
    return (x: number, y: number) => field((x - centerX) / unit, (y - centerY) / unit)
  }
  const flowStep = 0.6 * cell / pieceHeight

  /** Carimba um glifo: onde dois se cruzam, fica o mais aceso. */
  const stamp = (shape: number, x: number, y: number, color: number, alpha: number) => {
    const shiftedX = (x - bounds.left - size / 2 + 0.5) * SUBPIXELS
    const shiftedY = (y - bounds.top - size / 2 + 0.5) * SUBPIXELS
    const stepX = Math.round(shiftedX)
    const stepY = Math.round(shiftedY)
    const left = Math.floor(stepX / SUBPIXELS)
    const top = Math.floor(stepY / SUBPIXELS)
    if (left < 0 || top < 0 || left + size > bounds.width || top + size > bounds.height) return
    let source = ((shape * SUBPIXELS + stepY - top * SUBPIXELS) * SUBPIXELS + stepX - left * SUBPIXELS) * size * size
    for (let row = 0; row < size; row++) {
      let target = (top + row) * bounds.width + left
      for (let column = 0; column < size; column++, target++) {
        const value = coverage[source++]!
        if (value === 0) continue
        const opacity = value * alpha | 0
        if (opacity > pixels[target]! >>> 24) pixels[target] = (opacity << 24 | color) >>> 0
      }
    }
  }

  /** Carimba um traço, + ou * na direção `flow`; entre duas das quatro direções, um pouco de cada. */
  const stampStroke = (kind: number, flow: number, x: number, y: number, color: number, alpha: number) => {
    const turn = flow / (Math.PI / 4)
    const direction = Math.round(turn)
    const offset = turn - direction
    // O * é quase igual nas quatro: misturado, só perderia brilho.
    const blend = kind === STROKE_KINDS - 1 ? 0 : clamp((Math.abs(offset) - 0.35) / 0.15) * 0.5
    const getShape = (value: number) => DOT_SIZES + kind * ANGLES + ((value % ANGLES) + ANGLES) % ANGLES
    stamp(getShape(direction), x, y, color, alpha * (1 - 0.6 * blend))
    if (blend > 0.02) stamp(getShape(direction + Math.sign(offset)), x, y, color, alpha * 1.4 * blend)
  }

  return {
    draw(time, joinTime, revealTime, chrome) {
      pixels.fill(0)
      const angle = time / CHROME_LOOP_SECONDS * 2 * Math.PI
      // Os três partem apagados, como no HTML do servidor, e cada um já acende num momento do cromo.
      const light = getLoaderLight(time)
      const fields = LOADER_PIECES.map((_, index) => createChromeField(angle + index * 2 * Math.PI / 3, light))
      // Quem pousa já mostra o cromo que a cena acende ali. Sem ele (a tela mudou de tamanho), um parecido.
      const settledField = chrome && chrome.cell === cell && chrome.width === layout.width && chrome.height === layout.height
        ? createChromeSampler(chrome, joinTime ?? 0)
        : createSettledField(angle, light)
      const floats = LOADER_PIECES.map((_, index) => Math.sin(time / FLOAT.seconds * 2 * Math.PI * (1 + index * 0.13)) * FLOAT.reach * unit)
      for (const route of joinTime === null ? heldRoutes : routes) {
        const { piece, source, delay, jitter } = route
        const { x: cellX, y: cellY, floor, bevelAngle } = cells[source]!
        const progress = joinTime === null ? 0 : getGlyphProgress(joinTime, delay + jitter)
        let alpha = mix(route.startAlpha, route.endAlpha, clamp(progress * 1.6 - 0.3))
        if (progress === 1) alpha *= getSymbolFade(getRevealProgress(revealTime, delay))
        if (alpha <= 0.01) continue
        const fromX = centers[piece]!.x + cellX * pieceHeight
        const fromY = centers[piece]!.y + cellY * pieceHeight + floats[piece]!
        let x = fromX
        let y = fromY
        let brightness = progress < 1 ? Math.max(fields[piece]!(cellX, cellY), getCellFloor(floor, light)) : 0
        let flightAngle = 0
        let motion = 0
        let glow = 0
        if (progress > 0) {
          const deltaX = route.toX - fromX
          const deltaY = route.toY - fromY
          const bend = Math.sin(Math.PI * progress) * route.swirl
          x = fromX + deltaX * progress - deltaY * bend
          y = fromY + deltaY * progress + deltaX * bend
          // No caminho o ponto vira traço, deitado na direção em que voa.
          motion = Math.sin(Math.PI * progress)
          brightness = mix(brightness, settledField(route.toX, route.toY), progress) + 0.1 * motion
          const turn = Math.PI * Math.cos(Math.PI * progress) * route.swirl
          flightAngle = Math.atan2(deltaY + deltaX * turn, deltaX - deltaY * turn)
          // Um brilho leve ao pousar.
          const sinceLanding = joinTime! - delay - jitter - LOADER_JOIN.flight * 0.86
          glow = 0.12 * Math.exp(-((sinceLanding / 0.16) ** 2)) + 0.1 * motion
        }
        const energy = getGlyphEnergy(brightness)
        // Tinta e nível do shader da cena: fria nas sombras, puxando ao verde da marca nas altas luzes.
        const heat = clamp((energy - 0.55) / 0.45)
        const warmth = heat * heat * (3 - 2 * heat)
        const level = (0.55 + 0.95 * energy) * (1 + glow) * 255
        const red = Math.min(255, mix(0.62, 0.86, warmth) * level)
        const green = Math.min(255, mix(0.66, 0.97, warmth) * level)
        const blue = Math.min(255, mix(0.72, 0.76, warmth) * level)
        const color = blue << 16 | green << 8 | red
        // Perto de um limite, a forma seguinte aparece por cima da atual, em vez de tomar o lugar dela.
        const stage = getGlyphStage(energy)
        if (stage < 1) {
          const radius = 0.07 + 0.27 * brightness + 0.08 * energy
          const shape = Math.max(0, Math.min(DOT_SIZES - 1, Math.round((radius - DOT_RADIUS_MIN) / DOT_RADIUS_SPAN * (DOT_SIZES - 1))))
          stamp(shape, x, y, color, alpha * Math.min(1, 2 - 2 * stage))
        }
        if (stage === 0) continue
        const restAngle = progress > 0.5
          ? getFlowAngle(settledField, route.toX, route.toY, cell)
          : bevelAngle ?? getFlowAngle(fields[piece]!, cellX, cellY, flowStep)
        const flow = mixAngle(restAngle, flightAngle, smooth((motion - 0.1) / 0.5))
        const kind = Math.max(0, Math.ceil(stage) - 2)
        if (stage < 1) stampStroke(0, flow, x, y, color, alpha * Math.min(1, 2 * stage))
        else {
          stampStroke(kind, flow, x, y, color, alpha)
          if (stage > kind + 1 && kind < STROKE_KINDS - 1) stampStroke(kind + 1, flow, x, y, color, alpha * (stage - kind - 1))
        }
      }
      context.putImageData(image, 0, 0)
    },
  }
}

export type LoaderMessage =
  | { type: 'layout'; layout: LoaderLayout; canvas?: OffscreenCanvas }
  /** Hora de começar a união, em ms desde 1970 (a página e o worker têm relógios próprios). */
  | { type: 'join'; startTime: number; chrome?: LoaderChrome }
  /** Até onde a página já acendeu o cromo da cena, em segundos de união. */
  | { type: 'reveal'; time: number }

/**
 * O laço do loading, igual no worker e na página. O símbolo pousado só se apaga até onde a página
 * confirmou o cromo da cena: se ela atrasar, ele espera, e não fica um buraco no lugar.
 */
export function runLoader({ onFirstFrame }: { onFirstFrame: () => void }) {
  let context: Context2d | null = null
  let renderer: LoaderRenderer | undefined
  let startTime: number | undefined
  let joinStart: number | undefined
  let chrome: LoaderChrome | undefined
  let revealTime = 0
  let frame = 0
  let drawnCount = 0
  const getEpoch = () => performance.timeOrigin + performance.now()
  const step = () => {
    frame = requestAnimationFrame(step)
    if (!renderer) return
    const now = getEpoch()
    startTime ??= now
    const joinTime = joinStart === undefined || now < joinStart ? null : Math.min(LOADER_JOIN_SECONDS, (now - joinStart) / 1000)
    renderer.draw((now - startTime) / 1000, joinTime, Math.min(joinTime ?? 0, revealTime), chrome)
    // No segundo quadro o primeiro já está na tela: só então o SVG pode sair de baixo.
    drawnCount++
    if (drawnCount === 2) onFirstFrame()
  }
  return {
    handleMessage(message: LoaderMessage, canvas?: HTMLCanvasElement | OffscreenCanvas) {
      if (message.type === 'join') {
        joinStart = message.startTime
        chrome = message.chrome
      }
      else if (message.type === 'reveal') revealTime = message.time
      else {
        // Sem aceleração: um canvas 2D na placa de vídeo entraria na fila da compilação.
        if (canvas) context = canvas.getContext('2d', { willReadFrequently: true }) as Context2d | null
        if (context) renderer = createLoaderRenderer(context, message.layout)
        if (!frame) step()
      }
    },
    stop() {
      cancelAnimationFrame(frame)
      renderer = undefined
    },
  }
}
