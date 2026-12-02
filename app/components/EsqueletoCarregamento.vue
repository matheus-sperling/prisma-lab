<script setup lang="ts">
// Silhueta de uma lista que ainda vai chegar, com as mesmas medidas do conteúdo real, para nada
// pular quando os dados entram. Só aparece se a espera passar de ~300 ms (.esqueleto-carregamento em
// main.css). Leitores de tela ouvem só o rótulo.
//   linhas:  linhas de tabela (moeda, nome, valores à direita)
//   cartoes: cartões em grade (título, etiqueta, três números e um rodapé)
//   lista:   linha do tempo de sinais (etiqueta e duas linhas de texto)
withDefaults(defineProps<{ rotulo: string; variante?: 'linhas' | 'cartoes' | 'lista'; quantidade?: number }>(), { variante: 'linhas', quantidade: 4 })
// Larguras variadas: linhas idênticas parecem grade, não texto.
const larguras = ['62%', '48%', '70%', '54%']
</script>

<template>
  <div class="esqueleto-carregamento" :class="`em-${variante}`" role="status">
    <span class="sr-only">{{ rotulo }}</span>
    <template v-if="variante === 'cartoes'">
      <div v-for="n in quantidade" :key="n" class="painel esqueleto-cartao" aria-hidden="true">
        <div class="esqueleto-cabecalho">
          <div class="esqueleto-linhas">
            <i class="esqueleto titulo" :style="{ width: larguras[n % 4] }" />
            <i class="esqueleto" style="width: 40%" />
          </div>
          <i class="esqueleto pilula" />
        </div>
        <div class="esqueleto-metricas">
          <span v-for="m in 3" :key="m" class="esqueleto-linhas"><i class="esqueleto" style="width: 50%" /><i class="esqueleto cifra" /></span>
        </div>
        <i class="esqueleto" style="width: 34%" />
      </div>
    </template>
    <template v-else-if="variante === 'lista'">
      <div v-for="n in quantidade" :key="n" class="esqueleto-item" aria-hidden="true">
        <i class="esqueleto pilula" />
        <span class="esqueleto-linhas">
          <i class="esqueleto" style="width: 30%" />
          <i class="esqueleto" :style="{ width: larguras[n % 4] }" />
        </span>
      </div>
    </template>
    <template v-else>
      <div v-for="n in quantidade" :key="n" class="esqueleto-linha" aria-hidden="true">
        <i class="esqueleto avatar" />
        <span class="esqueleto-linhas">
          <i class="esqueleto" :style="{ width: larguras[n % 4] }" />
          <i class="esqueleto" style="width: 36%" />
        </span>
        <i class="esqueleto valor" />
        <i class="esqueleto valor largo" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.esqueleto-carregamento { container-type: inline-size; min-width: 0; }
.esqueleto { display: block; height: .75rem; border-radius: .3rem; }
.esqueleto-linhas { display: grid; flex: 1 1 auto; gap: .45rem; min-width: 0; }
.esqueleto.titulo { height: 1.05rem; }
.esqueleto.pilula { flex: none; width: 4.25rem; height: 1.5rem; border-radius: 999px; }

/* Linhas: mesma altura das linhas da tabela (moeda de 2rem + 0,75rem em cima e embaixo). */
.esqueleto-linha { display: flex; align-items: center; gap: .7rem 1.5rem; min-height: 3.55rem; padding: .75rem var(--painel-espaco); }
.esqueleto-linha + .esqueleto-linha { border-top: 1px solid var(--linha-suave); }
.esqueleto-linha .esqueleto-linhas { gap: .4rem; max-width: 16rem; }
.esqueleto.avatar { flex: none; width: 2rem; height: 2rem; margin-inline-end: -.8rem; border-radius: 50%; }
.esqueleto.valor { flex: none; width: 4.5rem; margin-inline-start: auto; }
.esqueleto.valor.largo { width: 6rem; margin-inline-start: 0; }
@container (max-width: 30rem) { .esqueleto.valor.largo { display: none; } }

/* Cartões: a grade vem da página (experimento-grade, estrategia-grade). */
.em-cartoes { display: grid; gap: 1rem; }
.esqueleto-cartao { display: grid; gap: 1rem; min-height: 12.5rem; align-content: start; padding: var(--painel-espaco); }
.esqueleto-cabecalho { display: flex; align-items: start; gap: 1rem; }
.esqueleto-metricas { display: grid; grid-template-columns: 1.3fr 1fr .6fr; gap: .5rem; padding-block: .85rem; border-block: 1px solid var(--linha); }
.esqueleto.cifra { width: 70%; height: 1.15rem; }

/* Lista de sinais: etiqueta e duas linhas de texto. */
.em-lista { padding: .5rem var(--painel-espaco); }
.esqueleto-item { display: flex; align-items: start; gap: .75rem; padding: .8rem 0; }
.esqueleto-item .esqueleto-linhas { padding-top: .2rem; }
</style>
