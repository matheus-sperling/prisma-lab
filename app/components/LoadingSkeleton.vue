<script setup lang="ts">
// Silhueta de uma lista que ainda vai chegar, com as mesmas medidas do conteúdo real, para nada
// pular quando os dados entram. Só aparece se a espera passar de ~300 ms (.esqueleto-carregamento em
// main.css). Leitores de tela ouvem só o rótulo.
//   linhas:  linhas de tabela (moeda, nome, valores à direita)
//   cartoes: cartões em grade (título, etiqueta, três números e um rodapé)
//   lista:   linha do tempo de sinais (etiqueta e duas linhas de texto)
withDefaults(defineProps<{ label: string; variant?: 'lines' | 'cards' | 'list'; quantity?: number }>(), { variant: 'lines', quantity: 4 })
// Larguras variadas: linhas idênticas parecem grade, não texto.
const widths = ['62%', '48%', '70%', '54%']
</script>

<template>
  <div class="loading-skeleton" :class="`as-${variant}`" role="status">
    <span class="sr-only">{{ label }}</span>
    <template v-if="variant === 'cards'">
      <div v-for="n in quantity" :key="n" class="panel skeleton-card" aria-hidden="true">
        <div class="skeleton-header">
          <div class="skeleton-lines">
            <i class="skeleton title" :style="{ width: widths[n % 4] }" />
            <i class="skeleton" style="width: 40%" />
          </div>
          <i class="skeleton pill" />
        </div>
        <div class="skeleton-metrics">
          <span v-for="m in 3" :key="m" class="skeleton-lines"><i class="skeleton" style="width: 50%" /><i class="skeleton currency" /></span>
        </div>
        <i class="skeleton" style="width: 34%" />
      </div>
    </template>
    <template v-else-if="variant === 'list'">
      <div v-for="n in quantity" :key="n" class="skeleton-item" aria-hidden="true">
        <i class="skeleton pill" />
        <span class="skeleton-lines">
          <i class="skeleton" style="width: 30%" />
          <i class="skeleton" :style="{ width: widths[n % 4] }" />
        </span>
      </div>
    </template>
    <template v-else>
      <div v-for="n in quantity" :key="n" class="skeleton-line" aria-hidden="true">
        <i class="skeleton avatar" />
        <span class="skeleton-lines">
          <i class="skeleton" :style="{ width: widths[n % 4] }" />
          <i class="skeleton" style="width: 36%" />
        </span>
        <i class="skeleton value" />
        <i class="skeleton value wide" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.loading-skeleton { container-type: inline-size; min-width: 0; }
.skeleton { display: block; height: .75rem; border-radius: .3rem; }
.skeleton-lines { display: grid; flex: 1 1 auto; gap: .45rem; min-width: 0; }
.skeleton.title { height: 1.05rem; }
.skeleton.pill { flex: none; width: 4.25rem; height: 1.5rem; border-radius: 999px; }

/* Linhas: mesma altura das linhas da tabela (moeda de 2rem + 0,75rem em cima e embaixo). */
.skeleton-line { display: flex; align-items: center; gap: .7rem 1.5rem; min-height: 3.55rem; padding: .75rem var(--panel-gap); }
.skeleton-line + .skeleton-line { border-top: 1px solid var(--soft-line); }
.skeleton-line .skeleton-lines { gap: .4rem; max-width: 16rem; }
.skeleton.avatar { flex: none; width: 2rem; height: 2rem; margin-inline-end: -.8rem; border-radius: 50%; }
.skeleton.value { flex: none; width: 4.5rem; margin-inline-start: auto; }
.skeleton.value.wide { width: 6rem; margin-inline-start: 0; }
@container (max-width: 30rem) { .skeleton.value.wide { display: none; } }

/* Cartões: a grade vem da página (experimento-grade, estrategia-grade). */
.as-cards { display: grid; gap: 1rem; }
.skeleton-card { display: grid; gap: 1rem; min-height: 12.5rem; align-content: start; padding: var(--panel-gap); }
.skeleton-header { display: flex; align-items: start; gap: 1rem; }
.skeleton-metrics { display: grid; grid-template-columns: 1.3fr 1fr .6fr; gap: .5rem; padding-block: .85rem; border-block: 1px solid var(--line); }
.skeleton.currency { width: 70%; height: 1.15rem; }

/* Lista de sinais: etiqueta e duas linhas de texto. */
.as-list { padding: .5rem var(--panel-gap); }
.skeleton-item { display: flex; align-items: start; gap: .75rem; padding: .8rem 0; }
.skeleton-item .skeleton-lines { padding-top: .2rem; }
</style>
