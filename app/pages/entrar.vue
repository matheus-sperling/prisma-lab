<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Entrar · Prisma Lab' })

const route = useRoute()
const { loggedIn } = useUserSession()
if (loggedIn.value && !route.query.google) await navigateTo('/painel')

const messages: Record<string, string> = {
  cancelada: 'Entrada cancelada. Você pode tentar novamente.',
  negada: 'Esta Conta do Google ainda não tem acesso ao laboratório.',
  convite: 'Este convite não pôde ser ativado. Confira a conta indicada ou, se já o ativou, entre com a mesma conta.',
  expirada: 'Sua sessão expirou. Entre com o Google para continuar.',
  indisponivel: 'O acesso com Google ainda precisa ser configurado neste ambiente.',
  erro: 'Não foi possível entrar com o Google. Tente novamente.',
}
const feedbackMessage = computed(() => typeof route.query.google === 'string' ? messages[route.query.google] : undefined)
</script>

<template>
  <AccessScreen title="Entre no Prisma Lab" description="Use a Conta do Google autorizada para acessar o laboratório.">
    <div v-if="feedbackMessage" role="alert" class="notice notice-error w-full">
      <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
      <span class="notice-message">{{ feedbackMessage }}</span>
    </div>
    <GoogleSignInButton to="/api/auth/google" />
    <!-- No celular, "Pular introdução" da landing traz para cá: este link devolve à abertura. -->
    <UButton to="/" color="neutral" variant="ghost" size="md" leading-icon="i-lucide-arrow-left" class="access-back">Ver a introdução</UButton>
  </AccessScreen>
</template>
