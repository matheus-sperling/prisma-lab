<script setup lang="ts">
// Número que conta de zero até o valor quando a tela entra; depois acompanha o valor direto.
// Se o valor muda durante a contagem (cotação ao vivo), a contagem mira no valor mais novo.
// Leitores de tela recebem só o valor final.
import { gsap } from 'gsap'
import { countUpValue } from '../utils/choreography'

const props = withDefaults(defineProps<{ value: number; format?: (value: number) => string; duration?: number }>(), {
  format: (value: number) => String(Math.round(value)),
  duration: .9,
})

const progress = ref(1)
const shown = computed(() => props.format(countUpValue(progress.value, props.value)))
let tween: gsap.core.Tween | undefined

onMounted(() => {
  if (prefersReducedMotion() || !Number.isFinite(props.value) || props.value === 0) return
  progress.value = 0
  const state = { p: 0 }
  tween = gsap.to(state, { p: 1, duration: props.duration, delay: .25, ease: 'power2.out', onUpdate: () => { progress.value = state.p } })
})
onBeforeUnmount(() => tween?.kill())
</script>

<template>
  <span class="count-up"><span aria-hidden="true">{{ shown }}</span><span class="sr-only">{{ format(value) }}</span></span>
</template>

<style scoped>
.count-up { font-variant-numeric: tabular-nums; }
</style>
