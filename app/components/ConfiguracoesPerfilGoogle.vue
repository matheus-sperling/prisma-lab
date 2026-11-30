<script setup lang="ts">
import { rotuloPapel } from '#shared/utils/acesso'

const { user: usuario } = useUserSession()
</script>

<template>
  <section v-if="usuario" id="perfil" class="painel">
    <div class="painel-cabecalho"><h2>Conta do Google</h2><span class="texto-meta">{{ rotuloPapel(usuario.papel) }}</span></div>
    <div class="painel-corpo perfil-resumo">
      <AvatarUsuario :nome="usuario.nome" :url-avatar="usuario.urlAvatar" tamanho="grande" />
      <div class="perfil-detalhes">
        <strong>{{ usuario.nome }}</strong>
        <span>{{ usuario.email }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.perfil-resumo { display: flex; align-items: center; gap: .85rem; }
.perfil-detalhes { display: grid; gap: .2rem; min-width: 0; overflow-wrap: anywhere; }
.perfil-detalhes span { color: var(--suave); font-size: .875rem; }
</style>
