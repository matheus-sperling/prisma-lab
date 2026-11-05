<script setup lang="ts">
definePageMeta({ layout: false })
const route = useRoute(), busy = ref(false), error = ref('')
const { fetch } = useUserSession()
async function redeem() { busy.value = true; error.value = ''; try { await $fetch('/api/auth/invite', { method: 'POST', body: { token: route.query.token } }); await fetch(); await navigateTo('/') } catch (cause) { error.value = apiError(cause) } finally { busy.value = false } }
</script>
<template><div class="min-h-screen grid place-items-center p-6"><section class="panel max-w-md w-full p-8"><div class="eyebrow">PRISMA LAB · AVALIAÇÃO</div><h1>Acompanhe a pesquisa.</h1><p class="helper mt-4 mb-7">Seu convite dá acesso de leitura aos indicadores, experimentos, operações demo e resultados do TCC. O link pode ser utilizado uma vez.</p><div v-if="error" role="alert" class="notice error-notice">{{ error }}</div><UButton block :loading="busy" @click="redeem">Acessar como avaliador<UIcon name="i-lucide-arrow-right" /></UButton><NuxtLink to="/login" class="text-link mt-5">Entrar como administrador</NuxtLink></section></div></template>
