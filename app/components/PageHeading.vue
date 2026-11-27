<script setup lang="ts">
const props = defineProps<{ title: string; description?: string; eyebrow?: string }>()
const route = useRoute()
// Linha acima do título: o grupo da navegação (ex.: "Pesquisa"), salvo se a página indicar outra.
const kicker = computed(() => props.eyebrow ?? navSection(route.path).group)
</script>

<template>
  <header class="page-heading">
    <div class="min-w-0">
      <p v-if="kicker" class="page-eyebrow">{{ kicker }}</p>
      <h1>{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>
    <div v-if="$slots.default" class="page-actions"><slot /></div>
  </header>
</template>

<style scoped>
.page-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
</style>
