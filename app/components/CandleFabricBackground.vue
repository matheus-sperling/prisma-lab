<script setup lang="ts">
import { CandleFabric } from '~/utils/candle-fabric/engine'
import type { CandleFabricMood } from '~/utils/candle-fabric/model'

const props = withDefaults(defineProps<{ mood?: CandleFabricMood }>(), { mood: 'app' })
const host = ref<HTMLElement>()
let fabric: CandleFabric | undefined
let motion: MediaQueryList | undefined
const syncMotion = () => fabric?.setReduced(Boolean(motion?.matches))

onMounted(() => {
  if (!host.value) return
  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  fabric = new CandleFabric({ mood: props.mood, reduced: motion.matches }).attach(host.value)
  motion.addEventListener('change', syncMotion)
})
watch(() => props.mood, mood => fabric?.setMood(mood))
onBeforeUnmount(() => {
  motion?.removeEventListener('change', syncMotion)
  fabric?.dispose()
  fabric = undefined
})
</script>

<template>
  <div ref="host" class="candle-fabric-host" aria-hidden="true" />
</template>
