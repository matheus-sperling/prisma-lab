<script setup lang="ts">
// Loading da abertura da landing, em ASCII: gira enquanto o three.js baixa e, com a cena pronta
// (e pelo menos LOADER_MIN_SPIN_MS girando), escorre e vira o prisma em ASCII no lugar exato onde
// a cena vai acendê-lo. Avisa `morphed` com o prisma formado e `done` depois de sumir por cima do canvas.
import {
  LOADER_MIN_SPIN_MS,
  LOADER_MORPH_MS,
  composeLoaderLayout,
  getCellCenter,
  getLoaderFrame,
  type LoaderGlyphCell,
  type LoaderLayout,
} from '~/utils/ascii-loader'
import { PRISM_CELL_PX, getInitialTier, projectIntroFaceCorners } from '~/utils/prism-scene/model'

const props = defineProps<{ isSceneReady: boolean }>()
const emit = defineEmits<{ morphed: []; done: [] }>()

/** Depois de formado, o prisma em ASCII some por cima do canvas que acende por baixo. */
const FADE_DELAY_MS = 250
const FADE_MS = 700

const canvas = ref<HTMLCanvasElement | null>(null)
const isFading = ref(false)
let context: CanvasRenderingContext2D | null = null
let layout: LoaderLayout | undefined
let resizeObserver: ResizeObserver | undefined
let frameId = 0
let startTime = 0
let morphStartTime = 0
let hasMorphed = false
let doneTimer: ReturnType<typeof setTimeout> | undefined

function getCellSize() {
  const tier = getInitialTier({ isMobile: matchMedia('(pointer: coarse)').matches, cpuCount: navigator.hardwareConcurrency ?? 4 })
  return PRISM_CELL_PX[tier]
}

function handleResize() {
  const element = canvas.value
  if (!element) return
  const width = element.clientWidth
  const height = element.clientHeight
  if (width <= 0 || height <= 0) return
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  element.width = Math.round(width * pixelRatio)
  element.height = Math.round(height * pixelRatio)
  context = element.getContext('2d')
  context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  layout = composeLoaderLayout(projectIntroFaceCorners(width, height), { cell: getCellSize(), height })
  if (hasMorphed) draw(performance.now())
}

/** Tinta do prisma da cena: cinza-frio nas sombras puxando ao verde da marca nas altas luzes. */
function getInk(level: number) {
  const highlight = clamp01((level - 1.05) / 0.4)
  const red = (0.62 + (0.86 - 0.62) * highlight) * level
  const green = (0.66 + (0.97 - 0.66) * highlight) * level
  const blue = (0.72 + (0.76 - 0.72) * highlight) * level
  return `rgb(${toChannel(red)} ${toChannel(green)} ${toChannel(blue)})`
}
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const toChannel = (value: number) => Math.round(clamp01(value) * 255)

/** Desenha o glifo como o shader: ponto que cresce com o brilho ou traços finos de célula a célula. */
function drawGlyph(target: CanvasRenderingContext2D, cell: LoaderGlyphCell, cellSize: number) {
  const { x, y } = getCellCenter(layout!.grid, cell.column, cell.row)
  const ink = getInk(cell.level)
  if (cell.glyph === '.') {
    target.fillStyle = ink
    target.beginPath()
    target.arc(x, y, cellSize * (0.07 + 0.27 * cell.size), 0, Math.PI * 2)
    target.fill()
    return
  }
  const half = cellSize * 0.36
  const strokes: [number, number][] = {
    '-': [[1, 0]],
    '|': [[0, 1]],
    '/': [[Math.SQRT1_2, -Math.SQRT1_2]],
    '\\': [[Math.SQRT1_2, Math.SQRT1_2]],
    '+': [[1, 0], [0, 1]],
    'x': [[Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2]],
  }[cell.glyph] as [number, number][]
  target.strokeStyle = ink
  target.lineWidth = cellSize * 0.13
  target.beginPath()
  for (const [directionX, directionY] of strokes) {
    target.moveTo(x - directionX * half, y - directionY * half)
    target.lineTo(x + directionX * half, y + directionY * half)
  }
  target.stroke()
}

function draw(now: number) {
  const element = canvas.value
  if (!context || !layout || !element) return
  const elapsed = now - startTime
  const morph = morphStartTime ? (now - morphStartTime) / LOADER_MORPH_MS : 0
  context.clearRect(0, 0, element.clientWidth, element.clientHeight)
  for (const cell of getLoaderFrame(layout, elapsed, morph)) drawGlyph(context, cell, layout.grid.cell)
}

function tick(now: number) {
  if (!morphStartTime && props.isSceneReady && now - startTime >= LOADER_MIN_SPIN_MS) morphStartTime = now
  draw(now)
  if (morphStartTime && now - morphStartTime >= LOADER_MORPH_MS) return finishMorph()
  frameId = requestAnimationFrame(tick)
}

function finishMorph() {
  hasMorphed = true
  emit('morphed')
  doneTimer = setTimeout(() => {
    isFading.value = true
    doneTimer = setTimeout(() => emit('done'), FADE_MS)
  }, FADE_DELAY_MS)
}

onMounted(() => {
  startTime = performance.now()
  handleResize()
  resizeObserver = new ResizeObserver(handleResize)
  if (canvas.value) resizeObserver.observe(canvas.value)
  frameId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  clearTimeout(doneTimer)
  resizeObserver?.disconnect()
})
</script>

<template>
  <canvas ref="canvas" class="ascii-loader" :class="{ 'is-fading': isFading }" aria-hidden="true" />
</template>

<style scoped>
.ascii-loader { position: absolute; inset: 0; width: 100%; height: 100%; transition: opacity .7s ease; }
.ascii-loader.is-fading { opacity: 0; }
</style>
