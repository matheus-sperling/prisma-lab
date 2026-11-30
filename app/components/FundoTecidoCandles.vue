<script setup lang="ts">
import { TecidoCandles } from '~/utils/tecido-candles/motor'
import type { ModoTecido } from '~/utils/tecido-candles/modelo'

// `foco`: elemento que fica "sobre" o tecido (sombra, vinco, onda ao passar o mouse).
const props = withDefaults(defineProps<{ modo?: ModoTecido; foco?: HTMLElement | null }>(), { modo: 'app', foco: null })
const hospedeiro = ref<HTMLElement>()
let tecido: TecidoCandles | undefined

onMounted(() => {
  if (!hospedeiro.value) return
  tecido = new TecidoCandles({ modo: props.modo }).anexar(hospedeiro.value)
  tecido.acompanhar(props.foco ?? null)
})
watch(() => props.modo, modo => tecido?.definirModo(modo))
watch(() => props.foco, elemento => tecido?.acompanhar(elemento ?? null))
onBeforeUnmount(() => {
  tecido?.descartar()
  tecido = undefined
})
</script>

<template>
  <div ref="hospedeiro" class="tecido-candles-hospedeiro" aria-hidden="true" />
</template>
