<script setup lang="ts">
const props = withDefaults(defineProps<{ name?: string; avatarUrl?: string; size?: 'sm' | 'lg' }>(), { name: '', size: 'sm' })
const failed = ref(false)
const initial = computed(() => props.name.trim().slice(0, 1).toUpperCase() || '?')
watch(() => props.avatarUrl, () => { failed.value = false })
</script>

<template>
  <span class="user-avatar" :class="{ 'is-large': size === 'lg' }">
    <img v-if="avatarUrl && !failed" :src="avatarUrl" :alt="`Foto de ${name}`" referrerpolicy="no-referrer" @error="failed = true" />
    <span v-else aria-hidden="true">{{ initial }}</span>
  </span>
</template>

<style scoped>
.user-avatar { flex-shrink: 0; overflow: hidden; }
.user-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
.user-avatar.is-large { width: 48px; height: 48px; font-size: 1.375rem; }
</style>
