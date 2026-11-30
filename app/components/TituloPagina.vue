<script setup lang="ts">
const props = defineProps<{ titulo: string; descricao?: string; sobretitulo?: string }>()
const rota = useRoute()
// Linha acima do título: o grupo da navegação (ex.: "Pesquisa"), salvo se a página indicar outra.
const sobretituloPagina = computed(() => props.sobretitulo ?? secaoNavegacao(rota.path).grupo)
</script>

<template>
  <header class="pagina-cabecalho">
    <div class="min-w-0">
      <p v-if="sobretituloPagina" class="pagina-sobretitulo">{{ sobretituloPagina }}</p>
      <h1>{{ titulo }}</h1>
      <p v-if="descricao">{{ descricao }}</p>
    </div>
    <div v-if="$slots.default" class="pagina-acoes"><slot /></div>
  </header>
</template>

<style scoped>
.pagina-acoes { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
</style>
