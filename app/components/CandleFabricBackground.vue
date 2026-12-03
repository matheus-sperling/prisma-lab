<script setup lang="ts">
import { CandleFabric } from '~/utils/candle-fabric/engine'
import type { FabricMode } from '~/utils/candle-fabric/model'

// `foco`: elemento que fica "sobre" o tecido (sombra, vinco, onda ao passar o mouse).
const props = withDefaults(defineProps<{ mode?: FabricMode; focus?: HTMLElement | null }>(), { mode: 'app', focus: null })
const host = ref<HTMLElement>()
let fabric: CandleFabric | undefined

onMounted(() => {
  if (!host.value) return
  fabric = new CandleFabric({ mode: props.mode }).attach(host.value)
  fabric.track(props.focus ?? null)
})
watch(() => props.mode, mode => fabric?.setMode(mode))
watch(() => props.focus, element => fabric?.track(element ?? null))
onBeforeUnmount(() => {
  fabric?.discard()
  fabric = undefined
})
</script>

<template>
  <div ref="host" class="candle-fabric-host" aria-hidden="true" />
</template>
