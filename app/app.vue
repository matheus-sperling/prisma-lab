<script setup lang="ts">
import { pt_br } from '@nuxt/ui/locale'

// Avisos empilhados atrás do mais novo (abrem ao passar o mouse) e com 4 s de duração.
const notificador = { expand: false, duration: 4000 }
</script>

<template>
  <UApp :locale="pt_br" :toaster="notificador">
    <NuxtLayout><NuxtPage /></NuxtLayout>
  </UApp>
</template>
