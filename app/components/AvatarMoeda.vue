<script setup lang="ts">
import { CARTEIRA } from '#shared/dados/carteira'

const props = defineProps<{ ativo: string; pequeno?: boolean }>()
const cores: Record<string, string> = { BTC: '#f7931a', ETH: '#8796e7', SOL: '#9d70ed', BNB: '#e7bb35', USDC: '#2775ca', XRP: '#d9e0e8', DOGE: '#bf9b30', ADA: '#428ce0', LINK: '#3861d8', NEAR: '#9bdcc1', SUI: '#6fb9e3' }
const cor = computed(() => cores[props.ativo] ?? `hsl(${[...props.ativo].reduce((s, c) => s + c.charCodeAt(0) * 17, 0) % 360} 45% 65%)`)
const falhou = ref(false)
const urlIcone = computed(() => CARTEIRA.some(moeda => moeda.ativo === props.ativo) ? `/coins/${props.ativo.toLowerCase()}.webp` : null)
watch(urlIcone, () => { falhou.value = false })
</script>

<template>
  <span class="moeda-avatar" :class="{ pequeno, 'com-icone': urlIcone && !falhou }" :style="{ '--cor-moeda': cor }" aria-hidden="true">
    <img v-if="urlIcone && !falhou" :src="urlIcone" alt="" loading="lazy" @error="falhou = true" />
    <span v-else>{{ ativo.slice(0, 1) }}</span>
  </span>
</template>

<style scoped>
.moeda-avatar { overflow: hidden; }
.moeda-avatar.com-icone { padding: 0; background: #0b0c0f; }
.moeda-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
</style>
