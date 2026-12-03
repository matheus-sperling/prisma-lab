<script setup lang="ts">
import type { Operand, SeriesKind } from '#shared/types/lab'
import { series, SERIES_LABELS } from '#shared/utils/strategy'

const model = defineModel<Operand>({ required: true })
const props = defineProps<{ allowsConstant?: boolean; label: string }>()
const id = useId()

const options = computed(() => [
  ...(props.allowsConstant ? [{ label: 'Valor fixo', value: 'constant' }] : []),
  ...Object.entries(SERIES_LABELS).map(([value, label]) => ({ label, value })),
])

function change(value: string) {
  model.value = value === 'constant' ? { type: 'constant', value: 30 }
    : series(value as SeriesKind, value.startsWith('bb') || value === 'ema' || value === 'sma' ? 20 : 14)
}
</script>

<template>
  <div class="operand-editor">
    <div>
      <label :for="id">{{ label }}</label>
      <AppSelect :id="id" :model-value="model.type === 'constant' ? 'constant' : model.series" :options="options" @update:model-value="change" />
    </div>
    <label v-if="model.type === 'constant'" class="operand-parameter">
      Valor fixo
      <input v-model.number="model.value" type="number" step="any" min="-1000000000000" max="1000000000000" required />
    </label>
    <template v-else>
      <div v-if="model.series.startsWith('macd')" class="operand-parameters">
        <label class="operand-parameter">Rápido<input v-model.number="model.fastPeriod" type="number" min="2" max="100" required /></label>
        <label class="operand-parameter">Lento<input v-model.number="model.slowPeriod" type="number" min="3" max="200" required /></label>
        <label class="operand-parameter">Sinal<input v-model.number="model.signalPeriod" type="number" min="2" max="100" required /></label>
      </div>
      <div v-else-if="!['close', 'volume'].includes(model.series)" class="operand-parameters">
        <label class="operand-parameter">
          Período
          <input v-model.number="model.period" type="number" min="2" max="200" required />
        </label>
        <label v-if="model.series.startsWith('bb')" class="operand-parameter">
          Desvio padrão
          <input v-model.number="model.deviation" type="number" min="0.1" max="5" step="any" required />
        </label>
      </div>
    </template>
  </div>
</template>

<style scoped>
.operand-editor { display: grid; min-width: 0; gap: .45rem; }
.operand-parameters { display: flex; flex-wrap: wrap; gap: .45rem; }
.operand-parameter { flex: 1 1 4rem; min-width: 0; margin: 0; color: var(--muted); font-size: .75rem; }
.operand-parameter input { display: block; margin-top: .25rem; }
</style>
