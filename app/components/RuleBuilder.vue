<script setup lang="ts">
import type { RuleGroup, SeriesOperand } from '#shared/types/lab'
import { condition, group, OPERATOR_LABELS } from '#shared/utils/strategy'
const model = defineModel<RuleGroup>({ required: true })
withDefaults(defineProps<{ depth?: number }>(), { depth: 0 })
</script>
<template><div class="rule-group"><div class="flex flex-wrap items-center justify-between gap-3"><div class="flex flex-wrap items-center gap-3"><span class="text-sm muted">Atender</span><div class="segment-control"><button :class="{ active: model.logic === 'AND' }" @click="model.logic = 'AND'">Todas (E)</button><button :class="{ active: model.logic === 'OR' }" @click="model.logic = 'OR'">Qualquer (OU)</button></div></div><span class="text-xs text-slate-400">{{ model.children.length }} condição(ões)</span></div><div v-for="(node, index) in model.children" :key="index"><div v-if="node.type === 'condition'" class="condition-line"><OperandEditor :model-value="node.left" label="Indicador à esquerda" @update:model-value="node.left = $event as SeriesOperand" /><select v-model="node.operator" aria-label="Operador de comparação"><option v-for="(label, value) in OPERATOR_LABELS" :key="value" :value="value">{{ label }}</option></select><OperandEditor v-model="node.right" allow-constant label="Valor ou indicador à direita" /><button class="icon-button" aria-label="Remover condição" :disabled="model.children.length < 2" @click="model.children.splice(index, 1)"><UIcon name="i-lucide-x" /></button></div><div v-else class="nested-group"><RuleBuilder :model-value="node" :depth="depth + 1" @update:model-value="model.children[index] = $event" /><button class="icon-button" aria-label="Remover grupo" :disabled="model.children.length < 2" @click="model.children.splice(index, 1)"><UIcon name="i-lucide-x" /></button></div></div><div class="flex flex-wrap gap-3 mt-4"><UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-plus" :disabled="model.children.length >= 16" @click="model.children.push(condition())">Condição</UButton><UButton v-if="depth < 3" size="xs" color="neutral" variant="ghost" icon="i-lucide-braces" :disabled="model.children.length >= 16" @click="model.children.push(group('AND', [condition()]))">Grupo E/OU</UButton></div></div></template>
<style scoped>
.condition-line { display: grid; grid-template-columns: minmax(0,1fr) 176px minmax(0,1fr) 44px; gap: 12px; align-items: center; margin-top: 16px; }
.condition-line>select { font-size: 1rem; padding: 12px; }
.nested-group { display: flex; gap: 8px; align-items: start; }
.nested-group>.rule-group { flex: 1; min-width: 0; }
.nested-group>.icon-button { margin-top: 25px; }
@media(max-width:1200px) {
  .condition-line { grid-template-columns: minmax(0,1fr) 176px 44px; border-bottom: 1px solid #293345; padding-bottom: 16px; }
  .condition-line>:nth-child(3) { grid-column: 1/3; grid-row: 2; }
  .condition-line>:nth-child(4) { grid-column: 3; grid-row: 1; }
}
@media(max-width:600px) {
  .condition-line { grid-template-columns: minmax(0,1fr) 44px; }
  .condition-line>:nth-child(2) { grid-column: 1; grid-row: 2; }
  .condition-line>:nth-child(3) { grid-column: 1; grid-row: 3; }
  .condition-line>:nth-child(4) { grid-column: 2; }
}
</style>
