<script setup lang="ts">
// Loading da abertura da landing: um anel fino de traços com a cabeça acesa girando e a cauda
// apagando atrás. Vem pronto no HTML do servidor e gira só com CSS (o transform de um degradê, que o
// navegador anima fora do JavaScript): não trava enquanto o three.js baixa e a cena compila. O centro
// e o raio são os do círculo inscrito do prisma da abertura. Os traços são uma máscara parada, em
// arco sobre dois círculos exatos: o anel é uma imagem só. Um elemento por traço não serve, porque o
// navegador encaixa cada um no pixel por conta própria e o anel fica torto. Quando a cena fica
// pronta, os glifos do contorno do prisma ocupam estas mesmas casas e esticam o anel até o triângulo
// (uAssemble no shader do prisma).
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_RADIUS_RATIO,
  LOADER_RING_GLYPH_COUNT,
  LOADER_RING_INK,
  LOADER_TURN_SECONDS,
  composeIntroTriangleHeightCss,
  composeRingDashMask,
  composeRingStrandMask,
  composeRingSweepStops,
} from '~/utils/ascii-loader'

// A cabeça do shader brilha 1.2 × a tinta, o que satura perto do branco; a cauda apaga pela opacidade.
const INK = LOADER_RING_INK.map(channel => Math.min(255, Math.round(channel * 1.2 * 255))).join(' ')

const rootStyle = {
  '--triangle-height': composeIntroTriangleHeightCss(),
  '--radius': `calc(var(--triangle-height) * ${LOADER_RADIUS_RATIO})`,
  '--center-drop': `calc(var(--triangle-height) * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
  '--turn': `${LOADER_TURN_SECONDS}s`,
  '--ink': `rgb(${INK})`,
  '--strand-mask': composeRingStrandMask(),
  '--regular-dash-mask': composeRingDashMask(LOADER_RING_GLYPH_COUNT.regular),
  '--compact-dash-mask': composeRingDashMask(LOADER_RING_GLYPH_COUNT.compact),
  '--tail': `conic-gradient(${composeRingSweepStops().map(stop => `rgb(${INK} / ${stop.opacity}) ${(stop.turn * 100).toFixed(3)}%`).join(', ')})`,
}
</script>

<template>
  <div class="ascii-spinner" :style="rootStyle" aria-hidden="true">
    <div class="ascii-spinner-ring">
      <div class="ascii-spinner-sweep" />
    </div>
  </div>
</template>

<style scoped>
.ascii-spinner { container-type: size; position: absolute; inset: 0; pointer-events: none; transition: opacity .3s ease; }
.ascii-spinner-ring {
  --dash-mask: var(--regular-dash-mask);
  position: absolute;
  /* Folga de 2px em volta do fio de fora, para a borda suave dele não ser cortada. */
  --half-size: calc(var(--radius) + 2px);
  left: calc(50% - var(--half-size));
  top: calc(50% + var(--center-drop) - var(--half-size));
  width: calc(var(--half-size) * 2);
  height: calc(var(--half-size) * 2);
  -webkit-mask-image: var(--strand-mask), var(--dash-mask);
  -webkit-mask-composite: source-in;
  mask-image: var(--strand-mask), var(--dash-mask);
  mask-composite: intersect;
}
/* As medidas de LOADER_COMPACT_MAX_SIZE. */
@container (max-width: 640px) or (max-height: 480px) {
  .ascii-spinner-ring { --dash-mask: var(--compact-dash-mask); }
}
.ascii-spinner-sweep {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--tail);
  will-change: transform;
  animation: ascii-spinner-turn var(--turn) linear infinite;
}
@keyframes ascii-spinner-turn { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) {
  .ascii-spinner { display: none; }
}
</style>
