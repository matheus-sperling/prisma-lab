<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'

const props = defineProps<{ asset: string; small?: boolean }>()
const colors: Record<string, string> = { BTC: '#f7931a', ETH: '#8796e7', SOL: '#9d70ed', BNB: '#e7bb35', USDC: '#2775ca', XRP: '#d9e0e8', DOGE: '#bf9b30', ADA: '#428ce0', LINK: '#3861d8', NEAR: '#9bdcc1', SUI: '#6fb9e3' }
const color = computed(() => colors[props.asset] ?? `hsl(${[...props.asset].reduce((s, c) => s + c.charCodeAt(0) * 17, 0) % 360} 45% 65%)`)
const hasFailed = ref(false)
const iconUrl = computed(() => PORTFOLIO.some(coin => coin.asset === props.asset) ? `/coins/${props.asset.toLowerCase()}.webp` : null)
watch(iconUrl, () => { hasFailed.value = false })
</script>

<template>
  <span class="coin-avatar" :class="{ small, 'with-icon': iconUrl && !hasFailed }" :style="{ '--coin-color': color }" aria-hidden="true">
    <img v-if="iconUrl && !hasFailed" :src="iconUrl" alt="" loading="lazy" @error="hasFailed = true" />
    <span v-else>{{ asset.slice(0, 1) }}</span>
  </span>
</template>

<style scoped>
.coin-avatar { overflow: hidden; }
.coin-avatar.with-icon { padding: 0; background: #0b0c0f; }
.coin-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
</style>
