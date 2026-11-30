<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Entrar · Prisma Lab' })

const rota = useRoute()
const { loggedIn: conectado } = useUserSession()
if (conectado.value && !rota.query.google) await navigateTo('/')

const mensagens: Record<string, string> = {
  cancelada: 'Entrada cancelada. Você pode tentar novamente.',
  negada: 'Esta Conta do Google ainda não tem acesso ao laboratório.',
  convite: 'Este convite não pôde ser ativado. Confira a conta indicada ou, se já o ativou, entre com a mesma conta.',
  expirada: 'Sua sessão expirou. Entre com o Google para continuar.',
  indisponivel: 'O acesso com Google ainda precisa ser configurado neste ambiente.',
  erro: 'Não foi possível entrar com o Google. Tente novamente.',
}
const retorno = computed(() => typeof rota.query.google === 'string' ? mensagens[rota.query.google] : undefined)
</script>

<template>
  <TelaAcesso titulo="Entre no Prisma Lab" descricao="Use a Conta do Google autorizada para acessar o laboratório.">
    <div v-if="retorno" role="alert" class="aviso aviso-erro w-full">
      <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
      <span class="aviso-mensagem">{{ retorno }}</span>
    </div>
    <BotaoEntrarGoogle destino="/api/auth/google" />
  </TelaAcesso>
</template>
