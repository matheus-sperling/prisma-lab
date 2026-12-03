<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Convite · Prisma Lab' })

const route = useRoute()
const code = computed(() => typeof route.query.codigo === 'string' && /^[A-Za-z0-9_-]{43}$/.test(route.query.codigo) ? route.query.codigo : null)
</script>

<template>
  <AccessScreen
    :title="code ? 'Convite para o Prisma Lab' : 'Convite inválido'"
    :description="code ? 'Entre com a Conta do Google indicada no convite para ativar seu acesso à pesquisa.' : undefined">
    <GoogleSignInButton v-if="code" :to="`/api/auth/google?invite=${code}`" />
    <div v-else role="alert" class="notice notice-error">
      <UIcon name="i-lucide-link-2-off" aria-hidden="true" />
      <span class="notice-message">Este link de convite está incompleto. Peça um novo link ao administrador.</span>
    </div>
    <NuxtLink to="/entrar" class="text-link access-feedback">
      <UIcon name="i-lucide-arrow-left" aria-hidden="true" />Voltar para a entrada
    </NuxtLink>
  </AccessScreen>
</template>
