<script setup lang="ts">
import type { Operand, SeriesKind } from '#shared/types/lab'
import { series, SERIES_LABELS } from '#shared/utils/strategy'

const model = defineModel<Operand>({ required: true })
defineProps<{ allowConstant?: boolean; label: string }>()
const id = useId()

function change(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  model.value = value === 'constant' ? { kind: 'constant', value: 30 }
    : series(value as SeriesKind, value.startsWith('bb') || value === 'ema' || value === 'sma' ? 20 : 14)
}
</script>

<template>
  <div class="operand-editor">
    <div>
      <label :for="id">{{ label }}</label>
      <select :id="id" :value="model.kind === 'constant' ? 'constant' : model.series" @change="change">
        <option v-if="allowConstant" value="constant">Valor fixo</option>
        <option v-for="(text, value) in SERIES_LABELS" :key="value" :value="value">{{ text }}</option>
      </select>
    </div>
    <label v-if="model.kind === 'constant'" class="operand-parameter">
      Valor fixo
      <input v-model.number="model.value" type="number" step="any" min="-1000000000000" max="1000000000000" required />
    </label>
    <template v-else>
      <div v-if="model.series.startsWith('macd')" class="operand-parameters">
        <label class="operand-parameter">Rápido<input v-model.number="model.fast" type="number" min="2" max="100" required /></label>
        <label class="operand-parameter">Lento<input v-model.number="model.slow" type="number" min="3" max="200" required /></label>
        <label class="operand-parameter">Sinal<input v-model.number="model.signal" type="number" min="2" max="100" required /></label>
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
