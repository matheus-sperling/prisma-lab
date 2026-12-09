<script setup lang="ts">
// Letreiro "PRISMA / LAB" em ASCII. O servidor manda o texto puro (ASCII_WORDMARK); no navegador um
// canvas assume o desenho com o mesmo ASCII procedural, ondas líquidas e sopro do prisma da cena.
import { WORDMARK_SCATTER_PADDING_PX, composeWordmarkField, createWordmarkRenderer } from '~/utils/ascii-wordmark-renderer'

const props = defineProps<{ isReduced?: boolean }>()

const host = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const isCanvasReady = ref(false)
let renderer: ReturnType<typeof createWordmarkRenderer> | undefined
let resizeObserver: ResizeObserver | undefined

const canvasOffsetStyle = {
  top: `${-WORDMARK_SCATTER_PADDING_PX}px`,
  left: `${-WORDMARK_SCATTER_PADDING_PX}px`,
}

onMounted(async () => {
  const element = host.value!
  const style = getComputedStyle(element)
  // Carrega cada face da fonte mono por conta própria: o fonts.load() falha inteiro se uma só das
  // faces registradas der erro, e sem a Geist Mono as letras saem finas (com a fonte reserva).
  const primaryFamily = style.fontFamily.split(',')[0]!.replaceAll('"', '').trim()
  await Promise.allSettled([...document.fonts].filter(face => face.family.replaceAll('"', '') === primaryFamily).map(face => face.load()))
  if (!host.value || !canvas.value) return
  const field = composeWordmarkField(style.fontFamily)
  renderer = createWordmarkRenderer({ canvas: canvas.value, host: element, field, isReduced: !!props.isReduced })
  const handleResize = () => renderer?.resize(element.clientWidth, element.clientHeight)
  handleResize()
  resizeObserver = new ResizeObserver(handleResize)
  resizeObserver.observe(element)
  isCanvasReady.value = true
})

watch(() => props.isReduced, isReduced => renderer?.setReduced(!!isReduced))

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  renderer?.destroy()
})
</script>

<template>
  <span ref="host" class="ascii-wordmark" :class="{ 'is-canvas-ready': isCanvasReady }" aria-hidden="true">
    <pre>{{ ASCII_WORDMARK }}</pre>
    <canvas ref="canvas" :style="canvasOffsetStyle" />
  </span>
</template>

<style scoped>
/* A grade do fallback preserva exatamente a caixa do título; o canvas herda essa caixa e ganha
   uma margem transparente para os glifos soprados pelo cursor voarem sem corte. */
.ascii-wordmark {
  position: relative;
  display: block;
  width: fit-content;
  font: 600 clamp(1.5px, .22vw, 4.5px)/.9 var(--font-mono);
  letter-spacing: 0;
}
.ascii-wordmark pre { font: inherit; white-space: pre; }
.ascii-wordmark canvas { position: absolute; display: none; pointer-events: none; }
.ascii-wordmark.is-canvas-ready pre { visibility: hidden; }
.ascii-wordmark.is-canvas-ready canvas { display: block; }
</style>
