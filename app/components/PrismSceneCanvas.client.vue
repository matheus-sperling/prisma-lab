<script setup lang="ts">
// Hospeda a cena 3D da landing. O three.js só é baixado aqui, por import dinâmico, depois de
// confirmar que há WebGL2; sem ele (ou se o contexto cair) a página fica com o prisma em CSS.
// O palco não recebe cliques (pointer-events: none), então o cursor é ouvido na janela.
import type { PrismScene, SceneMarks } from '~/utils/prism-scene/engine'
import type { LoaderChrome } from '~/utils/prism-loader'
import type { CandleInput } from '~/utils/prism-scene/model'
import type { StageRevealPatch, TestLiveMarketSnapshot } from '~/utils/prism-scene/stage-ascii'

// rayChanges: variação de 24 h de cada moeda, na ordem dos raios (null = sem cotação ainda);
// rayCandles: candles de hora em hora das últimas 24 h de cada uma (null = ainda sem).
// assemble: o cromo que acende onde os símbolos do loading pousam (0 = nada aceso, 1 = prisma inteiro).
// isHeld: a cena só começa a carregar quando soltar (abrir o 3D prende a página, e o loading entra antes).
// onMarks é função, não evento: chega a cada quadro e a página move o cartão do raio sob o cursor sem reatividade.
const props = defineProps<{ progress: number; intro: number; assemble: number; isReduced: boolean; isPaused: boolean; isHeld?: boolean; rayChanges: readonly (number | null)[]; rayCandles: readonly (readonly CandleInput[] | null)[]; onMarks?: (marks: SceneMarks) => void }>()
// ready leva o cromo da união, para o loading (undefined se ele já saiu da tela).
const emit = defineEmits<{ ready: [chrome?: LoaderChrome]; fallback: [] }>()
const host = ref<HTMLElement | null>(null)
let scene: PrismScene | undefined
let pendingStageReveal: StageRevealPatch | null = null
let pendingTestMarket: TestLiveMarketSnapshot | null = null
let isUnmounted = false

function hasWebgl2() {
  try { return !!document.createElement('canvas').getContext('webgl2') }
  catch { return false }
}

onMounted(() => {
  if (!props.isHeld) return void load()
  const unwatch = watch(() => props.isHeld, () => {
    unwatch()
    void load()
  })
})

async function load() {
  if (!hasWebgl2()) return emit('fallback')
  try {
    const { PrismScene } = await import('~/utils/prism-scene/engine')
    if (isUnmounted || !host.value) return
    scene = new PrismScene({ isReduced: props.isReduced, onReady: chrome => emit('ready', chrome), onFallback: () => emit('fallback'), onMarks: marks => props.onMarks?.(marks) })
    scene.setProgress(props.progress)
    scene.setIntro(props.intro)
    scene.setAssemble(props.assemble)
    scene.setPaused(props.isPaused)
    scene.setRayChanges(props.rayChanges)
    scene.setRayCandles(props.rayCandles)
    if (pendingStageReveal) scene.setStageReveal(pendingStageReveal)
    if (pendingTestMarket) scene.setTestMarket(pendingTestMarket)
    scene.attach(host.value)
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', handlePointerLeave)
  }
  catch {
    emit('fallback')
  }
}

/** Só o mouse move o prisma: no toque, o dedo rolando a página não deve girá-lo. */
function handlePointerMove(event: PointerEvent) {
  if (event.pointerType === 'mouse') scene?.setPointer(event.clientX, event.clientY)
}

function handlePointerLeave() {
  scene?.clearPointer()
}

/** A página acende o leque quando o sinal sai do prisma e sincroniza os canais das ilustrações ASCII. */
defineExpose({
  flashRays: () => scene?.flashRays(),
  setStageReveal: (patch: StageRevealPatch) => {
    pendingStageReveal = pendingStageReveal ? { ...pendingStageReveal, ...patch } : { ...patch }
    scene?.setStageReveal(patch)
  },
  setTestMarket: (snapshot: TestLiveMarketSnapshot) => {
    pendingTestMarket = snapshot
    scene?.setTestMarket(snapshot)
  },
})

watch(() => props.progress, progress => scene?.setProgress(progress))
watch(() => props.intro, intro => scene?.setIntro(intro))
watch(() => props.assemble, assemble => scene?.setAssemble(assemble))
watch(() => props.isReduced, isReduced => scene?.setReduced(isReduced))
watch(() => props.isPaused, isPaused => scene?.setPaused(isPaused))
watch(() => props.rayChanges, changes => scene?.setRayChanges(changes))
watch(() => props.rayCandles, series => scene?.setRayCandles(series))

onBeforeUnmount(() => {
  isUnmounted = true
  window.removeEventListener('pointermove', handlePointerMove)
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
