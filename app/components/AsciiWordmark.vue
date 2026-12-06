<script setup lang="ts">
// Letreiro "PRISMA / LAB" em ASCII. O servidor manda o texto puro (ASCII_WORDMARK); no navegador um
// canvas assume o desenho e reage ao mouse. Com movimento reduzido o canvas fica parado.
import { createWordmarkRenderer, composeWordmarkField } from '~/utils/ascii-wordmark-renderer'

const props = defineProps<{ isReduced?: boolean }>()

const host = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const isCanvasReady = ref(false)
let renderer: ReturnType<typeof createWordmarkRenderer> | undefined
let resizeObserver: ResizeObserver | undefined

onMounted(async () => {
  const element = host.value!
  const style = getComputedStyle(element)
  // Carrega cada face da fonte mono por conta própria: o fonts.load() falha inteiro se uma só das
  // faces registradas der erro, e sem a Geist Mono as letras saem finas (com a fonte reserva).
  const primaryFamily = style.fontFamily.split(',')[0]!.replaceAll('"', '').trim()
  await Promise.allSettled([...document.fonts].filter(face => face.family.replaceAll('"', '') === primaryFamily).map(face => face.load()))
  if (!host.value || !canvas.value) return
  const field = composeWordmarkField(style.fontFamily)
  renderer = createWordmarkRenderer({ canvas: canvas.value, field, fontFamily: style.fontFamily, color: style.color, isReduced: !!props.isReduced })
  const handleResize = () => renderer?.resize(Number.parseFloat(getComputedStyle(element).fontSize))
  handleResize()
  resizeObserver = new ResizeObserver(handleResize)
  resizeObserver.observe(element)
  isCanvasReady.value = true
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  renderer?.destroy()
})
</script>

<template>
  <span ref="host" class="ascii-wordmark" :class="{ 'is-canvas-ready': isCanvasReady }" aria-hidden="true">
    <pre>{{ ASCII_WORDMARK }}</pre>
    <canvas ref="canvas" />
  </span>
</template>

<style scoped>
/* A grade é quadrada: 6 colunas de 0,6em = 4 linhas de 0,9em. A fonte é minúscula de propósito:
   de longe lê-se o letreiro; de perto, os caracteres. */
.ascii-wordmark {
  position: relative;
  display: block;
  width: fit-content;
  font: 600 clamp(2px, .22vw, 4.5px)/.9 var(--font-mono);
  letter-spacing: 0;
}
.ascii-wordmark pre { font: inherit; white-space: pre; }
.ascii-wordmark canvas { position: absolute; inset: 0; display: none; }
.ascii-wordmark.is-canvas-ready pre { visibility: hidden; }
.ascii-wordmark.is-canvas-ready canvas { display: block; }
</style>
