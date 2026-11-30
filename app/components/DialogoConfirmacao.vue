<script setup lang="ts">
const props = defineProps<{ aberto: boolean; titulo: string; descricao: string; rotuloConfirmar?: string; perigo?: boolean; ocupado?: boolean }>()
const emit = defineEmits<{ confirmar: []; fechar: [] }>()
const conteudo = useFocoDialogo(() => props.aberto)

function dispensar(estaAberto: boolean) {
  if (!estaAberto && !props.ocupado) emit('fechar')
}
</script>

<template>
  <UModal :open="aberto" :title="titulo" :description="descricao" :content="conteudo" :close="false" :dismissible="!ocupado" @update:open="dispensar">
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="ocupado" @click="emit('fechar')">Cancelar</UButton>
      <UButton :color="perigo ? 'error' : 'primary'" :loading="ocupado" @click="emit('confirmar')">{{ rotuloConfirmar ?? 'Confirmar' }}</UButton>
    </template>
  </UModal>
</template>
