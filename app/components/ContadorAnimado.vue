<script setup lang="ts">
// Número que conta de zero até o valor quando a tela entra; depois acompanha o valor direto.
// Se o valor muda durante a contagem (cotação ao vivo), a contagem mira no valor mais novo.
// Leitores de tela recebem só o valor final.
import { gsap } from 'gsap'
import { valorContagem } from '../utils/coreografia'

const props = withDefaults(defineProps<{ valor: number; formatador?: (numero: number) => string; duracao?: number }>(), {
  formatador: (numero: number) => String(Math.round(numero)),
  duracao: .9,
})

const progresso = ref(1)
const exibido = computed(() => props.formatador(valorContagem(progresso.value, props.valor)))
let animacao: gsap.core.Tween | undefined

onMounted(() => {
  if (!Number.isFinite(props.valor) || props.valor === 0) return
  progresso.value = 0
  const estado = { p: 0 }
  animacao = gsap.to(estado, { p: 1, duration: props.duracao, delay: .25, ease: 'power2.out', onUpdate: () => { progresso.value = estado.p } })
})
onBeforeUnmount(() => animacao?.kill())
</script>

<template>
  <span class="contador"><span aria-hidden="true">{{ exibido }}</span><span class="sr-only">{{ formatador(valor) }}</span></span>
</template>

<style scoped>
.contador { font-variant-numeric: tabular-nums; }
</style>
