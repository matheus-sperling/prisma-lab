<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Convite · Prisma Lab' })

const rota = useRoute()
const codigo = computed(() => typeof rota.query.codigo === 'string' && /^[A-Za-z0-9_-]{43}$/.test(rota.query.codigo) ? rota.query.codigo : null)
</script>

<template>
  <TelaAcesso
    :titulo="codigo ? 'Convite para o Prisma Lab' : 'Convite inválido'"
    :descricao="codigo ? 'Entre com a Conta do Google indicada no convite para ativar seu acesso à pesquisa.' : undefined"
  >
    <BotaoEntrarGoogle v-if="codigo" :destino="`/api/auth/google?convite=${codigo}`" />
    <div v-else role="alert" class="aviso aviso-erro">
      <UIcon name="i-lucide-link-2-off" aria-hidden="true" />
      <span class="aviso-mensagem">Este link de convite está incompleto. Peça um novo link ao administrador.</span>
    </div>
    <NuxtLink to="/entrar" class="link-texto acesso-retorno">
      <UIcon name="i-lucide-arrow-left" aria-hidden="true" />Voltar para a entrada
    </NuxtLink>
  </TelaAcesso>
</template>
