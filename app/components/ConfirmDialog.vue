<script setup lang="ts">
const props = defineProps<{ isOpen: boolean; title: string; description: string; confirmLabel?: string; isDanger?: boolean; isBusy?: boolean }>()
const emit = defineEmits<{ confirm: []; close: [] }>()
const content = useDialogFocus(() => props.isOpen)

function handleOpenChange(isOpen: boolean) {
  if (!isOpen && !props.isBusy) emit('close')
}
</script>

<template>
  <UModal :open="isOpen" :title="title" :description="description" :content="content" :close="false" :dismissible="!isBusy" @update:open="handleOpenChange">
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="isBusy" @click="emit('close')">Cancelar</UButton>
      <UButton :color="isDanger ? 'error' : 'primary'" :loading="isBusy" @click="emit('confirm')">{{ confirmLabel ?? 'Confirmar' }}</UButton>
    </template>
  </UModal>
</template>
