<script setup lang="ts">
const props = withDefaults(defineProps<{ nome?: string; urlAvatar?: string; tamanho?: 'pequeno' | 'grande' }>(), { nome: '', tamanho: 'pequeno' })
const falhou = ref(false)
const inicial = computed(() => props.nome.trim().slice(0, 1).toUpperCase() || '?')
watch(() => props.urlAvatar, () => { falhou.value = false })
</script>

<template>
  <span class="usuario-avatar" :class="{ grande: tamanho === 'grande' }">
    <img v-if="urlAvatar && !falhou" :src="urlAvatar" :alt="`Foto de ${nome}`" referrerpolicy="no-referrer" @error="falhou = true" />
    <span v-else aria-hidden="true">{{ inicial }}</span>
  </span>
</template>

<style scoped>
.usuario-avatar { flex-shrink: 0; overflow: hidden; }
.usuario-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
.usuario-avatar.grande { width: 48px; height: 48px; font-size: 1.375rem; }
</style>
