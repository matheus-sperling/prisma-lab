<script setup lang="ts">
import { NuxtLink } from '#components'

defineProps<{ destino?: string }>()
</script>

<template>
  <component :is="destino ? NuxtLink : 'span'" :to="destino" class="marca">
    <img src="/favicon.svg" alt="" width="38" height="38" />
    <span class="marca-logotipo">Prisma<span>Lab</span></span>
  </component>
</template>
