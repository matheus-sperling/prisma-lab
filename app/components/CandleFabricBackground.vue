<script setup lang="ts">
import { CandleFabric } from '~/utils/candle-fabric/engine'
import type { CandleFabricMood } from '~/utils/candle-fabric/model'

// `focus`: elemento que fica "sobre" o tecido (sombra, vinco, onda ao passar o mouse).
const props = withDefaults(defineProps<{ mood?: CandleFabricMood; focus?: HTMLElement | null }>(), { mood: 'app', focus: null })
const host = ref<HTMLElement>()
let fabric: CandleFabric | undefined
let motion: MediaQueryList | undefined
const syncMotion = () => fabric?.setReduced(Boolean(motion?.matches))

onMounted(() => {
  if (!host.value) return
  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  fabric = new CandleFabric({ mood: props.mood, reduced: motion.matches }).attach(host.value)
  fabric.track(props.focus ?? null)
  motion.addEventListener('change', syncMotion)
})
watch(() => props.mood, mood => fabric?.setMood(mood))
watch(() => props.focus, element => fabric?.track(element ?? null))
onBeforeUnmount(() => {
  motion?.removeEventListener('change', syncMotion)
  fabric?.dispose()
  fabric = undefined
})
</script>

<template>
  <div ref="host" class="candle-fabric-host" aria-hidden="true" />
</template>
