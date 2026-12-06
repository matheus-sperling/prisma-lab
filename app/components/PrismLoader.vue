<script setup lang="ts">
// Prisma em ASCII da abertura: reto, no centro da tela, desde o HTML do servidor. Fica enquanto a
// cena 3D baixa; quando ela acende, a landing o leva até o lugar do prisma 3D (ver playIntro).
const ROW_COUNT = 18
const rows = composePrismAscii(ROW_COUNT).join('\n')
</script>

<template>
  <pre class="prism-loader" aria-hidden="true">{{ rows }}</pre>
</template>

<style scoped>
.prism-loader {
  margin: 0;
  /* 35 glifos de largura (0,6em cada): o triângulo fica com min(46vw, 22rem). Altura da linha em
     1,04em, ~1,73 vez a largura do glifo, para o triângulo sair equilátero. */
  font-family: var(--font-mono);
  font-size: calc(min(46vw, 22rem) / 21);
  line-height: 1.04;
  letter-spacing: 0;
  white-space: pre;
  user-select: none;
  /* Reflexo do cromo descendo pelo vidro, em loop: a faixa clara corre sobre os glifos. */
  color: transparent;
  background: linear-gradient(170deg, rgb(255 255 255 / .42) 38%, #fff 50%, rgb(255 255 255 / .42) 62%) 0 100% / 100% 300%;
  -webkit-background-clip: text;
  background-clip: text;
  animation: prism-loader-in .6s cubic-bezier(.16, 1, .3, 1) both, prism-loader-shine 2.4s linear infinite;
  will-change: transform, opacity;
}
@keyframes prism-loader-in { from { opacity: 0; } }
@keyframes prism-loader-shine { to { background-position: 0 0; } }
@media (prefers-reduced-motion: reduce) {
  .prism-loader { animation: prism-loader-in .3s ease both; background-position: 0 50%; }
}
</style>
