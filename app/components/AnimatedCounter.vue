<script setup lang="ts">
// Número que conta de zero até o valor quando a tela entra; depois acompanha o valor direto.
// Se o valor muda durante a contagem (cotação ao vivo), a contagem mira no valor mais novo.
// Leitores de tela recebem só o valor final.
import { gsap } from 'gsap'
import { getCountValue } from '../utils/choreography-timing'

const props = withDefaults(defineProps<{ value: number; formatter?: (number: number) => string; duration?: number }>(), {
  formatter: (number: number) => String(Math.round(number)),
  duration: .9,
})

const progress = ref(1)
const displayed = computed(() => props.formatter(getCountValue(progress.value, props.value)))
let animation: gsap.core.Tween | undefined

onMounted(() => {
  if (!Number.isFinite(props.value) || props.value === 0) return
  progress.value = 0
  const state = { p: 0 }
  animation = gsap.to(state, { p: 1, duration: props.duration, delay: .25, ease: 'power2.out', onUpdate: () => { progress.value = state.p } })
})
onBeforeUnmount(() => animation?.kill())
</script>

<template>
  <span class="counter"><span aria-hidden="true">{{ displayed }}</span><span class="sr-only">{{ formatter(value) }}</span></span>
</template>

<style scoped>
.counter { font-variant-numeric: tabular-nums; }
</style>
