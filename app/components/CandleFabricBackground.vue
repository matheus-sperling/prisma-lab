<script setup lang="ts">
import { CandleFabric } from '~/utils/candle-fabric/engine'
import type { CandleFabricMood } from '~/utils/candle-fabric/model'

// `focus`: elemento que fica "sobre" o tecido (sombra, vinco, onda ao passar o mouse).
const props = withDefaults(defineProps<{ mood?: CandleFabricMood; focus?: HTMLElement | null }>(), { mood: 'app', focus: null })
const host = ref<HTMLElement>()
let fabric: CandleFabric | undefined

onMounted(() => {
  if (!host.value) return
  fabric = new CandleFabric({ mood: props.mood }).attach(host.value)
  fabric.track(props.focus ?? null)
})
watch(() => props.mood, mood => fabric?.setMood(mood))
watch(() => props.focus, element => fabric?.track(element ?? null))
onBeforeUnmount(() => {
  fabric?.dispose()
  fabric = undefined
})
</script>

<template>
  <div ref="host" class="candle-fabric-host" aria-hidden="true" />
</template>
