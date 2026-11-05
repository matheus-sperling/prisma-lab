<script setup lang="ts">
const props = defineProps<{ asset: string; small?: boolean }>()
const colors: Record<string, string> = { BTC: '#f7931a', ETH: '#8796e7', SOL: '#9d70ed', BNB: '#e7bb35', USDC: '#2775ca', XRP: '#d9e0e8', DOGE: '#bf9b30', ADA: '#428ce0', LINK: '#3861d8', NEAR: '#9bdcc1', SUI: '#6fb9e3' }
const color = computed(() => colors[props.asset] ?? `hsl(${[...props.asset].reduce((s, c) => s + c.charCodeAt(0) * 17, 0) % 360} 45% 65%)`)
</script>
<template><span class="coin-avatar" :class="{ small }" :style="{ '--coin-color': color }" aria-hidden="true">{{ asset === 'BTC' ? '₿' : asset === 'ETH' ? 'Ξ' : asset.slice(0, 1) }}</span></template>
