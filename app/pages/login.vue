<script setup lang="ts">
definePageMeta({ layout: false })

const route = useRoute()
const { loggedIn } = useUserSession()
if (loggedIn.value && !route.query.google) await navigateTo('/')

const messages: Record<string, string> = {
  cancelled: 'Entrada cancelada. Você pode tentar novamente.',
  denied: 'Esta Conta do Google ainda não tem acesso ao laboratório.',
  invite: 'Este convite não pôde ser ativado. Confira a conta indicada ou, se já o ativou, entre com a mesma conta.',
  expired: 'Sua sessão expirou. Entre com o Google para continuar.',
  unavailable: 'O acesso com Google ainda precisa ser configurado neste ambiente.',
  error: 'Não foi possível entrar com o Google. Tente novamente.',
}
const feedback = computed(() => typeof route.query.google === 'string' ? messages[route.query.google] : undefined)
</script>

<template>
  <div class="auth-page">
    <section class="auth-art" aria-hidden="true">
      <div class="brand"><span class="brand-mark"><UIcon name="i-lucide-triangle" /></span><span>prisma<span class="brand-light">lab</span><small>CRYPTO RESEARCH</small></span></div>
      <div class="auth-visual"><span v-for="(height, i) in [28,44,32,55,40,64,49,77,62,89,73,101,83,115,96,108,88,118]" :key="i" class="auth-candle" :style="{ height: `${height * .55}px`, marginBottom: `${i * 2.3}px` }" /></div>
    </section>
    <main class="auth-form-wrap">
      <section class="auth-form">
        <h1>Entre no Prisma Lab</h1>
        <p>Use a Conta do Google autorizada para acessar o laboratório.</p>
        <div v-if="feedback" role="alert" class="notice error-notice">{{ feedback }}</div>
        <GoogleSignInButton to="/api/auth/google" />
      </section>
    </main>
  </div>
</template>
