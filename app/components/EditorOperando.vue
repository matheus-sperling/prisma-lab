<script setup lang="ts">
import type { Operando, TipoSerie } from '#shared/types/lab'
import { serie, ROTULOS_SERIE } from '#shared/utils/estrategia'

const modelo = defineModel<Operando>({ required: true })
const props = defineProps<{ permitirConstante?: boolean; rotulo: string }>()
const id = useId()

const opcoes = computed(() => [
  ...(props.permitirConstante ? [{ label: 'Valor fixo', value: 'constante' }] : []),
  ...Object.entries(ROTULOS_SERIE).map(([valor, label]) => ({ label, value: valor })),
])

function trocar(valor: string) {
  modelo.value = valor === 'constante' ? { tipo: 'constante', valor: 30 }
    : serie(valor as TipoSerie, valor.startsWith('bb') || valor === 'ema' || valor === 'sma' ? 20 : 14)
}
</script>

<template>
  <div class="operando-editor">
    <div>
      <label :for="id">{{ rotulo }}</label>
      <SeletorApp :id="id" :model-value="modelo.tipo === 'constante' ? 'constante' : modelo.indicador" :opcoes="opcoes" @update:model-value="trocar" />
    </div>
    <label v-if="modelo.tipo === 'constante'" class="operando-parametro">
      Valor fixo
      <input v-model.number="modelo.valor" type="number" step="any" min="-1000000000000" max="1000000000000" required />
    </label>
    <template v-else>
      <div v-if="modelo.indicador.startsWith('macd')" class="operando-parametros">
        <label class="operando-parametro">Rápido<input v-model.number="modelo.rapido" type="number" min="2" max="100" required /></label>
        <label class="operando-parametro">Lento<input v-model.number="modelo.lento" type="number" min="3" max="200" required /></label>
        <label class="operando-parametro">Sinal<input v-model.number="modelo.sinal" type="number" min="2" max="100" required /></label>
      </div>
      <div v-else-if="!['fechamento', 'volume'].includes(modelo.indicador)" class="operando-parametros">
        <label class="operando-parametro">
          Período
          <input v-model.number="modelo.periodo" type="number" min="2" max="200" required />
        </label>
        <label v-if="modelo.indicador.startsWith('bb')" class="operando-parametro">
          Desvio padrão
          <input v-model.number="modelo.desvio" type="number" min="0.1" max="5" step="any" required />
        </label>
      </div>
    </template>
  </div>
</template>

<style scoped>
.operando-editor { display: grid; min-width: 0; gap: .45rem; }
.operando-parametros { display: flex; flex-wrap: wrap; gap: .45rem; }
.operando-parametro { flex: 1 1 4rem; min-width: 0; margin: 0; color: var(--suave); font-size: .75rem; }
.operando-parametro input { display: block; margin-top: .25rem; }
</style>
