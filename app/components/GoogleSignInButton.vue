<script setup lang="ts">
defineProps<{ to: string }>()
</script>

<template>
  <NuxtLink :to="to" external class="google-sign-in">
    <img src="/google-g.png" alt="" width="18" height="18" />
    <span>Continuar com Google</span>
  </NuxtLink>
</template>

<style scoped>
.google-sign-in {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 48px;
  max-width: 100%;
  padding: 9px 16px;
  border: 1px solid #747775;
  border-radius: 4px;
  background: #fff;
  color: #1f1f1f;
  font: 500 14px / 20px 'Google Sans', 'Segoe UI', sans-serif;
}
.google-sign-in:hover { background: #f2f2f2; }
.google-sign-in:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
.google-sign-in img { flex-shrink: 0; }
</style>
