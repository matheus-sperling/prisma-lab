<script setup lang="ts">
import type { RuleGroup, SeriesOperand } from '#shared/types/lab'
import { condition, group, OPERATOR_LABELS } from '#shared/utils/strategy'

const operatorOptions = (Object.entries(OPERATOR_LABELS) as [keyof typeof OPERATOR_LABELS, string][]).map(([value, label]) => ({ label, value }))

const model = defineModel<RuleGroup>({ required: true })
withDefaults(defineProps<{ depth?: number; canRemove?: boolean }>(), { depth: 0 })
defineEmits<{ remove: [] }>()
</script>

<template>
  <div class="rule-group" :class="{ 'nested-rule': depth }" :data-surface="depth ? undefined : ''">
    <div class="rule-header">
      <div class="rule-logic">
        <span class="helper">{{ depth ? 'Neste grupo, atender' : 'Atender' }}</span>
        <div class="segment-control" role="group" aria-label="Combinação de condições">
          <button type="button" :aria-pressed="model.logic === 'AND'" @click="model.logic = 'AND'">Todas (E)</button>
          <button type="button" :aria-pressed="model.logic === 'OR'" @click="model.logic = 'OR'">Qualquer (OU)</button>
        </div>
      </div>
      <button v-if="depth" type="button" class="icon-button" :disabled="!canRemove" aria-label="Remover grupo" title="Remover grupo" @click="$emit('remove')">
        <UIcon name="i-lucide-x" aria-hidden="true" />
      </button>
    </div>
    <ul class="rule-items">
      <li v-for="(node, index) in model.children" :key="index">
        <div v-if="node.type === 'condition'" class="condition-line">
          <p class="condition-title" aria-hidden="true">Condição {{ index + 1 }}</p>
          <OperandEditor :model-value="node.left" label="Indicador à esquerda" @update:model-value="node.left = $event as SeriesOperand" />
          <label class="form-group">
            Operador
            <AppSelect v-model="node.operator" :options="operatorOptions" />
          </label>
          <OperandEditor v-model="node.right" allow-constant label="Valor ou indicador à direita" />
          <button type="button" class="icon-button remove-condition" :disabled="model.children.length < 2" aria-label="Remover condição" title="Remover condição" @click="model.children.splice(index, 1)">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
        </div>
        <RuleBuilder
          v-else
          :model-value="node"
          :depth="depth + 1"
          :can-remove="model.children.length > 1"
          @update:model-value="model.children[index] = $event"
          @remove="model.children.splice(index, 1)"
        />
      </li>
    </ul>
    <div class="rule-actions">
      <UButton type="button" size="xs" color="neutral" variant="ghost" icon="i-lucide-plus" :disabled="model.children.length >= 16" @click="model.children.push(condition())">Adicionar condição</UButton>
      <UButton v-if="depth < 3" type="button" size="xs" color="neutral" variant="ghost" icon="i-lucide-braces" :disabled="model.children.length >= 16" @click="model.children.push(group('AND', [condition()]))">Adicionar grupo</UButton>
    </div>
  </div>
</template>

<style scoped>
.rule-group { container-type: inline-size; min-width: 0; padding: 1rem var(--panel-padding); border: 1px solid var(--line); border-radius: var(--radius); background: color-mix(in srgb, var(--panel) 95%, transparent); }
/* Grupo aninhado: contorno tracejado, para ler como "subconjunto" e não como outro painel. */
.nested-rule { padding: .65rem .75rem; border-style: dashed; border-color: var(--control-line); border-radius: .625rem; background: rgb(255 255 255 / .015); }
.rule-header, .rule-logic, .rule-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .6rem; }
.rule-header { justify-content: space-between; margin-bottom: .75rem; }
.rule-items { display: grid; gap: .7rem; }
.condition-line { display: grid; grid-template-columns: minmax(0, 1fr) minmax(8rem, .65fr) minmax(0, 1fr) auto; align-items: start; gap: .65rem .85rem; padding-block: .75rem; border-top: 1px solid var(--line-soft); }
.condition-line > label { margin: 0; }
.condition-line > label :deep(.app-select) { margin-top: .4rem; }
.remove-condition { margin-top: 1.75rem; }
.rule-actions { margin-top: .5rem; }
.condition-title { display: none; }
/* Estreito: cada condição vira um bloco com título e o "x" de remover no canto, em vez de solto
   ao lado do primeiro campo. */
@container (max-width: 42rem) {
  .condition-line { position: relative; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
  .condition-title { display: flex; align-items: center; min-height: 2.75rem; margin-block: -.5rem -.35rem; color: var(--faint); font-size: .6875rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
  .remove-condition { position: absolute; top: .25rem; inset-inline-end: -.6rem; margin-top: 0; }
  .rule-actions :deep(button) { min-height: 2.75rem; }
}
@container (max-width: 15.5rem) {
  .rule-logic .segment-control { flex-wrap: wrap; }
}
</style>
