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
  type LoaderChrome,
  type LoaderHold,
} from '~/utils/prism-loader'
import { FIRST_FRAME_ROWS, GLYPH_TONES, composePieceGlyphs } from '~/utils/loader-glyphs'
import { getLoaderBounds, runLoader, type LoaderMessage } from '~/utils/loader-renderer'
import { PRISM_CELL_PX, QUALITY_TIERS, composeCellScript, getInitialTier } from '~/utils/prism-scene/model'

const FIRST_FRAME = composePieceGlyphs()
const FIRST_FRAME_COLUMNS = Math.ceil(FIRST_FRAME_ROWS / Math.sqrt(3)) + 1
const composePose = (index: number, hold: LoaderHold) => {
  const { x, y } = getHoldOffset(index, hold)
  return `translate(${x.toFixed(5)}em, ${y.toFixed(5)}em)`
}
const PIECES = LOADER_PIECES.map((_, index) => ({
  '--regular-pose': composePose(index, LOADER_HOLDS.regular),
  '--portrait-pose': composePose(index, LOADER_HOLDS.portrait),
}))

// O tamanho da célula depende do aparelho: sai antes da primeira pintura, para a malha não mudar depois.
useHead({ script: [{ key: 'prism-cell', innerHTML: composeCellScript() }] })

const rootStyle = {
  '--prism-height': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_SILHOUETTE_SCALE.toFixed(5)})`,
  '--first-frame-rows': FIRST_FRAME_ROWS,
  '--first-frame-columns': FIRST_FRAME_COLUMNS,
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

/** Começa a união, rumo ao cromo da cena (`chrome`), e devolve a hora dela, no relógio de performance.now(). */
async function join(chrome?: LoaderChrome): Promise<number> {
  await Promise.race([drawn, new Promise(resolve => setTimeout(resolve, FIRST_FRAME_LIMIT_MS))])
  // Uma folga curta para a mensagem chegar antes da hora marcada.
  const startTime = performance.now() + 20
  if (isDrawn.value) {
    send?.({ type: 'join', startTime: performance.timeOrigin + startTime, chrome })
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
      <symbol id="prism-loader-piece" :viewBox="`${-FIRST_FRAME_COLUMNS} 0 ${FIRST_FRAME_COLUMNS * 2} ${FIRST_FRAME_ROWS}`">
        <path v-for="(path, tone) in FIRST_FRAME" :key="tone" :d="path" fill="none" stroke-linecap="round" :stroke="GLYPH_TONES[tone]!.color" :stroke-width="GLYPH_TONES[tone]!.width" :stroke-dasharray="GLYPH_TONES[tone]!.dash" />
      </symbol>
    </svg>
    <div class="prism-loader-center">
      <div v-for="(style, index) in PIECES" :key="index" class="prism-loader-piece" :style="style">
        <div class="prism-loader-size">
          <div class="prism-loader-still"><svg><use href="#prism-loader-piece" /></svg></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.prism-loader { container-type: size; position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.prism-loader-symbols { position: absolute; }
.prism-loader-center { position: absolute; left: 50%; top: calc(50% + var(--center-drop)); font-size: var(--prism-height); }
.prism-loader-piece { position: absolute; transform: var(--regular-pose); }
.prism-loader-size { font-size: calc(1em * var(--regular-hold)); }
/* A peça tem meio prisma de altura e o centro dela na origem. O desenho começa na ponta de cima, com a
   célula da cena, e é cortado depois da última fileira que cabe. */
.prism-loader-still { --cell: var(--prism-cell, 7px); position: absolute; top: calc(-1em / 3); left: calc(var(--first-frame-columns) * -1 * var(--cell)); height: .5em; height: round(up, .5em - var(--cell) / 2, var(--cell)); overflow: hidden; }
.prism-loader-still svg { display: block; width: calc(var(--first-frame-columns) * 2 * var(--cell)); height: calc(var(--first-frame-rows) * var(--cell)); }
/* O canvas começa no mesmo quadro do SVG e toma o lugar dele de uma vez: os dois são iguais. */
.prism-loader :deep(.prism-loader-canvas) { position: absolute; opacity: 0; }
.prism-loader.is-drawn :deep(.prism-loader-canvas) { opacity: 1; }
.is-drawn .prism-loader-center { opacity: 0; }
.is-skipped .prism-loader-center { opacity: 0; transition: opacity .25s ease-out; }
@container (max-width: 640px) and (orientation: portrait) {
  .prism-loader-piece { transform: var(--portrait-pose); }
  .prism-loader-size { font-size: calc(1em * var(--portrait-hold)); }
}
@media (prefers-reduced-motion: reduce) {
  .prism-loader { display: none; }
}
</style>
