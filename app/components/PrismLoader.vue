<script setup lang="ts">
// Loading da abertura da landing: três prismas pequenos, em ASCII como o grande, cujos símbolos fluem
// até formá-lo. O primeiro quadro vem em SVG no HTML do servidor; com a página montada, um canvas o
// cobre e segue dali. Quem desenha é um worker (loader.worker.ts): abrir a página e compilar a cena
// prendem o JavaScript e a placa de vídeo por centenas de milissegundos, e nada disso o segura.
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_HOLDS,
  LOADER_JOIN,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  composeIntroTriangleHeightCss,
  composeLoaderLayout,
  getHoldOffset,
  type LoaderHold,
} from '~/utils/prism-loader'
import { GLYPH_TONES, composePieceGlyphs } from '~/utils/loader-glyphs'
import { getLoaderBounds, runLoader, type LoaderMessage } from '~/utils/loader-renderer'
import { PRISM_CELL_PX, QUALITY_TIERS, getInitialTier } from '~/utils/prism-scene/model'

/** Primeiro quadro, do servidor: detalhado no computador e com menos linhas na tela pequena. */
const FIRST_FRAMES = [
  { name: 'regular', rowCount: 54 },
  { name: 'compact', rowCount: 24 },
].map(({ name, rowCount }) => ({ name, cell: 100 / rowCount, paths: composePieceGlyphs(rowCount) }))
const composePose = (index: number, hold: LoaderHold) => {
  const { x, y } = getHoldOffset(index, hold)
  return `translate(${x.toFixed(5)}em, ${y.toFixed(5)}em)`
}
const PIECES = LOADER_PIECES.map((_, index) => ({
  '--regular-pose': composePose(index, LOADER_HOLDS.regular),
  '--portrait-pose': composePose(index, LOADER_HOLDS.portrait),
}))

const rootStyle = {
  '--prism-height': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_SILHOUETTE_SCALE.toFixed(5)})`,
  '--regular-hold': LOADER_HOLDS.regular.scale,
  '--portrait-hold': LOADER_HOLDS.portrait.scale,
  '--center-drop': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
}

/** O desenho começou (ou não vai começar): a página já pode abrir o que é pesado. */
const emit = defineEmits<{ started: [] }>()

/** Espera máxima pelo primeiro quadro do canvas antes de abrir sem a união. */
const FIRST_FRAME_LIMIT_MS = 1500

const root = ref<HTMLElement | null>(null)
const isDrawn = ref(false)
const isSkipped = ref(false)
let canvas: HTMLCanvasElement | undefined
let send: ((message: LoaderMessage) => void) | undefined
let stop: (() => void) | undefined
let resizeObserver: ResizeObserver | undefined
let resolveDrawn: () => void
const drawn = new Promise<void>((resolve) => { resolveDrawn = resolve })

function handleDrawn() {
  if (isDrawn.value) return
  isDrawn.value = true
  resolveDrawn()
  emit('started')
}

/** Medidas do desenho, com o buffer e a célula da cena (engine.ts), para cada símbolo pousar numa casa dela. */
function getLayout() {
  const { offsetWidth: width, offsetHeight: height } = root.value!
  const tier = getInitialTier({ isMobile: matchMedia('(pointer: coarse)').matches, cpuCount: navigator.hardwareConcurrency ?? 4 })
  const pixelRatio = Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[tier].pixelRatioCap)
  return { layout: composeLoaderLayout({ width, height, pixelRatio, cell: PRISM_CELL_PX[tier] * pixelRatio }), pixelRatio }
}

function placeCanvas() {
  const { layout, pixelRatio } = getLayout()
  const bounds = getLoaderBounds(layout)
  Object.assign(canvas!.style, { left: `${bounds.left / pixelRatio}px`, top: `${bounds.top / pixelRatio}px`, width: `${bounds.width / pixelRatio}px`, height: `${bounds.height / pixelRatio}px` })
  return layout
}

function createCanvas() {
  canvas?.remove()
  canvas = document.createElement('canvas')
  canvas.className = 'prism-loader-canvas'
  root.value!.append(canvas)
  return canvas
}

/** Sem canvas em worker (Safari antigo) ou se ele falhar, o mesmo desenho roda na página. */
function startOnPage() {
  stop?.()
  const loader = runLoader({ onFirstFrame: handleDrawn })
  const element = createCanvas()
  send = message => loader.handleMessage(message)
  stop = () => loader.stop()
  loader.handleMessage({ type: 'layout', layout: placeCanvas() }, element)
}

function start() {
  if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) return startOnPage()
  try {
    const worker = new Worker(new URL('../utils/loader.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = handleDrawn
    worker.onerror = () => { if (!isDrawn.value) startOnPage() }
    send = message => worker.postMessage(message)
    stop = () => worker.terminate()
    const offscreen = createCanvas().transferControlToOffscreen()
    worker.postMessage({ type: 'layout', layout: placeCanvas(), canvas: offscreen } satisfies LoaderMessage, [offscreen])
  }
  catch { startOnPage() }
}

/** Começa a união e devolve a hora dela, no relógio de performance.now(). */
async function join(): Promise<number> {
  await Promise.race([drawn, new Promise(resolve => setTimeout(resolve, FIRST_FRAME_LIMIT_MS))])
  // Uma folga curta para a mensagem chegar antes da hora marcada.
  const startTime = performance.now() + 20
  if (isDrawn.value) {
    send?.({ type: 'join', startTime: performance.timeOrigin + startTime })
    return startTime
  }
  // O desenho não veio: o quadro parado esmaece, e o cromo da cena já começa a acender.
  isSkipped.value = true
  return startTime - (LOADER_JOIN.flight + LOADER_JOIN.jitter) * 1000
}

/** Até onde (em segundos de união) a página já acendeu o cromo da cena. */
function setReveal(time: number) {
  send?.({ type: 'reveal', time })
}

defineExpose({ join, setReveal })
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !root.value?.offsetHeight) return emit('started')
  start()
  let isFirst = true
  resizeObserver = new ResizeObserver(() => {
    // O primeiro aviso é o tamanho que acabou de ser usado.
    if (!isFirst && root.value?.offsetHeight) send?.({ type: 'layout', layout: placeCanvas() })
    isFirst = false
  })
  resizeObserver.observe(root.value)
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  stop?.()
})
</script>

<template>
  <div ref="root" class="prism-loader" :class="{ 'is-drawn': isDrawn, 'is-skipped': isSkipped }" :style="rootStyle" aria-hidden="true">
    <svg class="prism-loader-symbols" width="0" height="0">
      <symbol v-for="frame in FIRST_FRAMES" :id="`prism-loader-${frame.name}`" :key="frame.name" viewBox="-60 -69 120 105">
        <path v-for="(path, tone) in frame.paths" :key="tone" :d="path" fill="none" stroke-linecap="round" :stroke="GLYPH_TONES[tone]!.color" :stroke-width="(GLYPH_TONES[tone]!.width * frame.cell).toFixed(2)" />
      </symbol>
    </svg>
    <div class="prism-loader-center">
      <div v-for="(style, index) in PIECES" :key="index" class="prism-loader-piece" :style="style">
        <div class="prism-loader-size">
          <svg v-for="frame in FIRST_FRAMES" :key="frame.name" class="prism-loader-still" :class="`is-${frame.name}`"><use :href="`#prism-loader-${frame.name}`" /></svg>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.prism-loader { container-type: size; position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.prism-loader-symbols { position: absolute; }
.prism-loader-center { position: absolute; left: 50%; top: calc(50% + var(--center-drop)); font-size: var(--prism-height); transition: opacity .25s ease-out; }
.prism-loader-piece { position: absolute; transform: var(--regular-pose); }
/* A moldura do SVG (120 × 105) tem o centro da peça na origem; a peça tem meio prisma de altura. */
.prism-loader-size { font-size: calc(1em * var(--regular-hold)); }
.prism-loader-still { position: absolute; left: -.3em; top: -.345em; width: .6em; height: .525em; }
.prism-loader-piece .is-compact { display: none; }
/* O canvas começa no mesmo quadro do SVG. Um entra enquanto o outro sai: somados, clareariam a tela. */
.prism-loader :deep(.prism-loader-canvas) { position: absolute; opacity: 0; transition: opacity .25s ease-out; }
.prism-loader.is-drawn :deep(.prism-loader-canvas) { opacity: 1; }
.is-drawn .prism-loader-center, .is-skipped .prism-loader-center { opacity: 0; }
@container (max-width: 640px) or (max-height: 480px) {
  .prism-loader-piece .is-regular { display: none; }
  .prism-loader-piece .is-compact { display: block; }
}
@container (max-width: 640px) and (orientation: portrait) {
  .prism-loader-piece { transform: var(--portrait-pose); }
  .prism-loader-size { font-size: calc(1em * var(--portrait-hold)); }
}
@media (prefers-reduced-motion: reduce) {
  .prism-loader { display: none; }
}
</style>
