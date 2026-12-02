<script setup lang="ts">
defineProps<{
  grupos: GrupoNavegacao[]
}>()
defineEmits<{ navegar: []; sair: [] }>()

import { podeGerenciarLab, rotuloPapel } from '#shared/utils/acesso'
import type { GrupoNavegacao } from '~/utils/navegacao'

const { user: usuario } = useUserSession()
const papelUsuario = computed(() => rotuloPapel(usuario.value?.papel))
</script>

<template>
  <div class="barra-lateral-interno">
    <MarcaLab destino="/" @click="$emit('navegar')" />
    <nav class="navegacao-lista" aria-label="Navegação principal">
      <div v-for="grupo in grupos" :key="grupo.titulo" class="navegacao-grupo">
        <p class="navegacao-grupo-titulo">{{ grupo.titulo }}</p>
        <NuxtLink
          v-for="link in grupo.links"
          :key="link.destino"
          :to="link.destino"
          class="navegacao-item"
          data-pressao="prisma"
          @click="$emit('navegar')"
        >
          <UIcon :name="link.icone" aria-hidden="true" />
          {{ link.rotulo }}
        </NuxtLink>
      </div>
    </nav>
    <div class="barra-lateral-base">
      <NuxtLink
        v-if="podeGerenciarLab(usuario?.papel)"
        to="/configuracoes"
        class="navegacao-item"
        data-pressao="prisma"
        @click="$emit('navegar')"
      ><UIcon name="i-lucide-settings-2" aria-hidden="true" />Configurações</NuxtLink>
      <div class="usuario-linha">
        <AvatarUsuario :nome="usuario?.nome" :url-avatar="usuario?.urlAvatar" />
        <div class="usuario-detalhes">
          <strong>{{ usuario?.nome }}</strong>
          <small>{{ papelUsuario }}</small>
        </div>
        <button type="button" class="botao-icone" aria-label="Sair" @click="$emit('sair')">
          <UIcon name="i-lucide-log-out" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>
