<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const token = computed(() => typeof route.query.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(route.query.token) ? route.query.token : null)
</script>

<template>
  <main class="min-h-screen grid place-items-center p-6">
    <section class="panel max-w-md w-full p-8">
      <h1>Convite para o Prisma Lab</h1>
      <p v-if="token" class="helper mt-4 mb-7">Use a Conta do Google indicada no convite para ativar seu acesso de leitura à pesquisa.</p>
      <GoogleSignInButton v-if="token" :to="`/api/auth/google?invite=${token}`" />
      <p v-else role="alert" class="notice error-notice mt-4">Este link de convite está incompleto. Peça um novo link ao administrador.</p>
      <NuxtLink to="/login" class="text-link mt-5">Voltar para a página de entrada</NuxtLink>
    </section>
  </main>
</template>
