<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Convite · Prisma Lab' })

const route = useRoute()
const token = computed(() => typeof route.query.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(route.query.token) ? route.query.token : null)
</script>

<template>
  <AccessScreen
    :title="token ? 'Convite para o Prisma Lab' : 'Convite inválido'"
    :description="token ? 'Entre com a Conta do Google indicada no convite para ativar seu acesso de leitura à pesquisa.' : undefined"
  >
    <GoogleSignInButton v-if="token" :to="`/api/auth/google?invite=${token}`" />
    <div v-else role="alert" class="notice error-notice">
      <UIcon name="i-lucide-link-2-off" aria-hidden="true" />
      <span class="notice-message">Este link de convite está incompleto. Peça um novo link ao administrador.</span>
    </div>
    <NuxtLink to="/login" class="text-link access-return">
      <UIcon name="i-lucide-arrow-left" aria-hidden="true" />Voltar para a entrada
    </NuxtLink>
  </AccessScreen>
</template>
