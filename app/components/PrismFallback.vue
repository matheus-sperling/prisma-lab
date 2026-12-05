<script setup lang="ts">
// Prisma desenhado só com CSS: aparece no HTML do servidor, sem JavaScript e quando não há WebGL.
// Mesma composição da abertura 3D: feixe branco pela esquerda, vidro no meio, espectro à direita.
</script>

<template>
  <div class="prism-fallback" aria-hidden="true">
    <span class="prism-fallback-beam" />
    <span class="prism-fallback-fan" />
    <span class="prism-fallback-glass" />
  </div>
</template>

<style scoped>
.prism-fallback {
  --size: min(34vw, 26rem);
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: radial-gradient(ellipse 60% 50% at 62% 50%, #10131a, transparent 70%);
}
.prism-fallback > span { position: absolute; top: 50%; }
.prism-fallback-beam {
  left: 0;
  width: calc(62% - var(--size) * .2);
  height: 2px;
  translate: 0 -50%;
  background: linear-gradient(90deg, transparent, #fff 70%);
  box-shadow: 0 0 14px 2px rgb(255 255 255 / .35);
}
.prism-fallback-fan {
  left: calc(62% + var(--size) * .18);
  width: 60vw;
  height: calc(var(--size) * 1.3);
  translate: 0 -50%;
  clip-path: polygon(0 50%, 100% 0, 100% 100%);
  background: linear-gradient(in oklab 180deg, var(--prism));
  opacity: .5;
  -webkit-mask: linear-gradient(90deg, #000, transparent 85%);
  mask: linear-gradient(90deg, #000, transparent 85%);
}
.prism-fallback-glass {
  left: calc(62% - var(--size) / 2);
  width: var(--size);
  height: calc(var(--size) * .866);
  translate: 0 -55%;
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  background:
    linear-gradient(118deg, transparent 42%, rgb(255 255 255 / .5) 49%, transparent 56%),
    linear-gradient(160deg, rgb(255 255 255 / .22), rgb(255 255 255 / .04) 50%, rgb(var(--accent-rgb) / .1));
  backdrop-filter: blur(3px) saturate(1.5);
}
@media (max-width: 720px) {
  .prism-fallback { --size: 62vw; }
  .prism-fallback > span { top: 34%; }
}
</style>
