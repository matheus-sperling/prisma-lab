<script setup lang="ts">
import { NuxtLink } from '#components'

defineProps<{ to?: string }>()
</script>

<template>
  <component :is="to ? NuxtLink : 'span'" :to="to" class="brand">
    <img src="/favicon.svg" alt="" width="38" height="38" />
    <span class="brand-wordmark">Prisma<span>Lab</span></span>
  </component>
</template>
