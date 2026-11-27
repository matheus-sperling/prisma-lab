<script setup lang="ts">
const props = defineProps<{ open: boolean; title: string; description: string; confirmLabel?: string; danger?: boolean; busy?: boolean }>()
const emit = defineEmits<{ confirm: []; close: [] }>()
const content = useDialogFocus(() => props.open)

function dismiss(open: boolean) {
  if (!open && !props.busy) emit('close')
}
</script>

<template>
  <UModal :open="open" :title="title" :description="description" :content="content" :close="false" :dismissible="!busy" @update:open="dismiss">
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('close')">Cancelar</UButton>
      <UButton :color="danger ? 'error' : 'primary'" :loading="busy" @click="emit('confirm')">{{ confirmLabel ?? 'Confirmar' }}</UButton>
    </template>
  </UModal>
</template>
