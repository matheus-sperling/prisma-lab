<script setup lang="ts">
// Hospeda a cena 3D da landing. O three.js só é baixado aqui, por import dinâmico, depois de
// confirmar que há WebGL2; sem ele (ou se o contexto cair) a página fica com o prisma em CSS.
// O palco não recebe cliques (pointer-events: none), então o cursor é ouvido na janela.
import type { PrismScene } from '~/utils/prism-scene/engine'
import { getWheelDistance } from '~/utils/prism-scene/model'

const props = defineProps<{ progress: number; isReduced: boolean; isPaused: boolean }>()
const emit = defineEmits<{ ready: []; fallback: [] }>()
const host = ref<HTMLElement | null>(null)
let scene: PrismScene | undefined
let isUnmounted = false

function hasWebgl2() {
  try { return !!document.createElement('canvas').getContext('webgl2') }
  catch { return false }
}

onMounted(async () => {
  if (!hasWebgl2()) return emit('fallback')
  try {
    const { PrismScene } = await import('~/utils/prism-scene/engine')
    if (isUnmounted || !host.value) return
    scene = new PrismScene({ isReduced: props.isReduced, onReady: () => emit('ready'), onFallback: () => emit('fallback') })
    scene.setProgress(props.progress)
    scene.setPaused(props.isPaused)
    scene.attach(host.value)
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('wheel', handleWheel, { passive: true })
    document.documentElement.addEventListener('pointerleave', handlePointerLeave)
  }
  catch {
    emit('fallback')
  }
})

/** Só o mouse move o prisma: no toque, o dedo rolando a página não deve girá-lo. */
function handlePointerMove(event: PointerEvent) {
  if (event.pointerType === 'mouse') scene?.setPointer(event.clientX, event.clientY)
}

/** A roda do mouse empurra os glifos que estão sob o cursor, no sentido da rolagem. */
function handleWheel(event: WheelEvent) {
  scene?.addScrollImpulse(getWheelDistance(event.deltaX, event.deltaMode, innerWidth), getWheelDistance(event.deltaY, event.deltaMode, innerHeight))
}

function handlePointerLeave() {
  scene?.clearPointer()
}

watch(() => props.progress, progress => scene?.setProgress(progress))
watch(() => props.isReduced, isReduced => scene?.setReduced(isReduced))
watch(() => props.isPaused, isPaused => scene?.setPaused(isPaused))

onBeforeUnmount(() => {
  isUnmounted = true
  window.removeEventListener('pointermove', handlePointerMove)
  window.removeEventListener('wheel', handleWheel)
  document.documentElement.removeEventListener('pointerleave', handlePointerLeave)
  scene?.discard()
  scene = undefined
})
</script>

<template>
  <div ref="host" class="prism-scene-host" aria-hidden="true" />
</template>

<style scoped>
.prism-scene-host { position: absolute; inset: 0; }
.prism-scene-host :deep(.prism-scene) { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity 1.1s cubic-bezier(.16, 1, .3, 1); }
.prism-scene-host :deep(.prism-scene[data-ready]) { opacity: 1; }
</style>
