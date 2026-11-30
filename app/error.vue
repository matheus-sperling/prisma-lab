<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const naoEncontrada = computed(() => props.error.statusCode === 404)
const titulo = computed(() => naoEncontrada.value ? 'Página não encontrada' : 'Não foi possível abrir esta página')
useHead({ title: () => `${titulo.value} · Prisma Lab` })
</script>

<template>
  <TelaAcesso
    :titulo="titulo"
    :descricao="naoEncontrada ? 'Confira o endereço ou volte para a página inicial do laboratório.' : 'Volte para a página inicial e tente acessar esta página novamente.'"
  >
    <UButton icon="i-lucide-arrow-left" @click="clearError({ redirect: '/' })">Voltar ao laboratório</UButton>
  </TelaAcesso>
</template>
