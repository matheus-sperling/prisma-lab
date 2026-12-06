<script setup lang="ts">
// Prisma desenhado só com CSS: aparece no HTML do servidor, sem JavaScript e quando não há WebGL.
// Mesma composição da abertura 3D: fundo escuro, feixe descendo do alto à esquerda, prisma de cromo
// à direita e o espectro saindo para baixo. O desenho só combina com a abertura: em outra parada
// (recarregando no meio da página, enquanto o 3D baixa) fica só a fumaça (isFigureVisible false).
withDefaults(defineProps<{ isFigureVisible?: boolean }>(), { isFigureVisible: true })
</script>

<template>
  <div class="prism-fallback" :class="{ 'is-figure-hidden': !isFigureVisible }" aria-hidden="true">
    <span class="prism-fallback-beam" />
    <span class="prism-fallback-fan" />
    <span class="prism-fallback-glass" />
  </div>
</template>

<style scoped>
.prism-fallback {
  --size: min(30vw, 24rem);
  --center-x: 66%;
  --center-y: 46%;
  position: absolute;
  inset: 0;
  overflow: hidden;
  /* Fumaça: manchas escuras sobrepostas, mais clara onde a luz entra no vidro. */
  background:
    radial-gradient(ellipse 34% 30% at 60% 42%, rgb(255 255 255 / .07), transparent 70%),
    radial-gradient(ellipse 50% 40% at 25% 70%, rgb(255 255 255 / .03), transparent 70%),
    radial-gradient(ellipse 45% 35% at 85% 20%, rgb(255 255 255 / .025), transparent 70%),
    #07080a;
}
.prism-fallback > span { position: absolute; transition: opacity .4s ease; }
.prism-fallback.is-figure-hidden > span { opacity: 0; }
.prism-fallback-beam {
  left: -5%;
  top: calc(var(--center-y) - 1px);
  width: calc(var(--center-x) - var(--size) * .2 + 5%);
  height: 2px;
  transform-origin: right center;
  rotate: 20deg;
  translate: 0 -2.2rem;
  background: linear-gradient(90deg, transparent, #fff 75%);
  box-shadow: 0 0 18px 3px rgb(255 255 255 / .28);
}
.prism-fallback-fan {
  left: calc(var(--center-x) + var(--size) * .15);
  top: var(--center-y);
  width: 55vw;
  height: calc(var(--size) * 1.2);
  transform-origin: left center;
  rotate: 18deg;
  translate: 0 -50%;
  clip-path: polygon(0 50%, 100% 0, 100% 100%);
  background: linear-gradient(in oklab 180deg, var(--prism));
  opacity: .42;
  -webkit-mask: linear-gradient(90deg, #000, transparent 85%);
  mask: linear-gradient(90deg, #000, transparent 85%);
}
.prism-fallback-glass {
  left: calc(var(--center-x) - var(--size) / 2);
  top: var(--center-y);
  width: var(--size);
  height: calc(var(--size) * .866);
  translate: 0 -62%;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  /* Cromo: faixas de reflexo preto e branco de alto contraste, como o metal líquido da cena 3D. */
  background: linear-gradient(
    160deg,
    #f2f4f7 0%, #5b6068 18%, #101215 30%, #d9dde3 44%, #2a2d33 58%, #0b0c0e 70%, #aeb3ba 86%, #3a3e45 100%
  );
}
@media (max-width: 720px) {
  .prism-fallback { --size: 58vw; --center-x: 50%; --center-y: 30%; }
}
</style>
