<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
// Logado volta ao painel; quem não entrou volta à página inicial pública.
const { loggedIn } = useUserSession()
const isNotFound = computed(() => props.error.statusCode === 404)
const title = computed(() => isNotFound.value ? 'Página não encontrada' : 'Não foi possível abrir esta página')
useHead({ title: () => `${title.value} · Prisma Lab` })
</script>

<template>
  <AccessScreen
    :title="title"
    :description="isNotFound ? 'Confira o endereço ou volte para a página inicial do laboratório.' : 'Volte para a página inicial e tente acessar esta página novamente.'">
    <UButton icon="i-lucide-arrow-left" @click="clearError({ redirect: loggedIn ? '/painel' : '/' })">Voltar ao laboratório</UButton>
  </AccessScreen>
</template>
