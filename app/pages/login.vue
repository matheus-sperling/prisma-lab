<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Entrar · Prisma Lab' })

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
  <AccessScreen title="Entre no Prisma Lab" description="Use a Conta do Google autorizada para acessar o laboratório.">
    <div v-if="feedback" role="alert" class="notice error-notice w-full">
      <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
      <span class="notice-message">{{ feedback }}</span>
    </div>
    <GoogleSignInButton to="/api/auth/google" />
  </AccessScreen>
</template>
