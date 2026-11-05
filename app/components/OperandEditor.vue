<script setup lang="ts">
import type { Operand, SeriesKind } from '#shared/types/lab'
import { series, SERIES_LABELS } from '#shared/utils/strategy'
const model = defineModel<Operand>({ required: true })
defineProps<{ allowConstant?: boolean; label: string }>()
function change(event: Event) { const value = (event.target as HTMLSelectElement).value; model.value = value === 'constant' ? { kind: 'constant', value: 30 } : series(value as SeriesKind, value.startsWith('bb') ? 20 : value === 'ema' || value === 'sma' ? 20 : 14) }
</script>
<template><div class="operand-editor"><select :aria-label="label" :value="model.kind === 'constant' ? 'constant' : model.series" @change="change"><option v-if="allowConstant" value="constant">Valor fixo</option><option v-for="(text, value) in SERIES_LABELS" :key="value" :value="value">{{ text }}</option></select><input v-if="model.kind === 'constant'" v-model.number="model.value" type="number" step="any" aria-label="Valor da comparação" /><template v-else><input v-if="!['close', 'volume'].includes(model.series) && !model.series.startsWith('macd')" v-model.number="model.period" type="number" min="2" max="200" aria-label="Período do indicador" title="Período" /><div v-if="model.series.startsWith('macd')" class="advanced-parameters"><input v-model.number="model.fast" type="number" min="2" max="100" aria-label="Período rápido MACD" title="Rápido" /><input v-model.number="model.slow" type="number" min="3" max="200" aria-label="Período lento MACD" title="Lento" /><input v-model.number="model.signal" type="number" min="2" max="100" aria-label="Sinal MACD" title="Sinal" /></div><input v-if="model.series.startsWith('bb')" v-model.number="model.deviation" type="number" min="0.1" max="5" step="0.1" aria-label="Desvio de Bollinger" title="Desvio padrão" /></template></div></template>
<style scoped>
.operand-editor { display: flex; gap: 8px; min-width: 0; align-items: center; flex-wrap: wrap; }
.operand-editor select { flex: 1; min-width: min(100%,150px); }
.operand-editor input { width: 80px; }
.advanced-parameters { display: flex; flex-wrap: wrap; gap: 6px; }
.advanced-parameters input { width: 64px; }
input,select { font-size: 1rem; padding: 12px; }
</style>
