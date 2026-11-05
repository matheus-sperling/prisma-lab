<script setup lang="ts">
defineProps<{ open: boolean; title: string; description: string; confirmLabel?: string; danger?: boolean; busy?: boolean }>()
defineEmits<{ confirm: []; close: [] }>()
</script>
<template><Teleport to="body"><div v-if="open" class="modal-backdrop" @click.self="$emit('close')"><section role="dialog" aria-modal="true" :aria-label="title" class="modal-panel"><div class="dialog-icon"><UIcon :name="danger ? 'i-lucide-triangle-alert' : 'i-lucide-arrow-left-right'" /></div><h2>{{ title }}</h2><p>{{ description }}</p><div class="flex justify-end gap-3 mt-6"><UButton color="neutral" variant="outline" :disabled="busy" @click="$emit('close')">Cancelar</UButton><UButton :color="danger ? 'error' : 'primary'" :loading="busy" @click="$emit('confirm')">{{ confirmLabel ?? 'Confirmar' }}</UButton></div></section></div></Teleport></template>
