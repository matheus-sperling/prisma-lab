<script setup lang="ts">
// Loading da abertura da landing: um anel fino de traços ASCII (- / | \) com a cabeça acesa girando
// e a cauda apagando atrás. Vem pronto no HTML do servidor e gira só com CSS (opacidade de cada
// traço, que o navegador anima fora do JavaScript): não trava enquanto o three.js baixa e a cena
// compila. O centro e o raio são os do círculo inscrito do prisma da abertura. Cada traço cai numa
// célula de uma grade, como os glifos da cena, o que dá o mesmo anel facetado em dois fios; quando a
// cena fica pronta, os glifos do contorno do prisma desenham este anel e o esticam até o triângulo
// (uAssemble no shader do prisma).
import {
  LOADER_CELL_PX,
  LOADER_CENTER_DROP_RATIO,
  LOADER_RADIUS_RATIO,
  LOADER_RING_INK,
  LOADER_TURN_SECONDS,
  composeIntroTriangleHeightCss,
  composeRingGlyphs,
  composeRingKeyframes,
} from '~/utils/ascii-loader'

// A cabeça do shader brilha 1.2 × a tinta, o que satura perto do branco; a cauda apaga pela opacidade.
const INK = `rgb(${LOADER_RING_INK.map(channel => Math.min(255, Math.round(channel * 1.2 * 255))).join(' ')})`

const glyphs = composeRingGlyphs().map(glyph => ({
  ...glyph,
  // O traço é a cabeça quando a volta passa pela sua fração dela.
  delay: (glyph.turn - 1) * LOADER_TURN_SECONDS,
}))

useHead({
  style: [{ key: 'ascii-spinner-keyframes', innerHTML: `@keyframes ascii-spinner-tail { ${composeRingKeyframes()} }` }],
})

const rootStyle = {
  '--triangle-height': composeIntroTriangleHeightCss(),
  '--radius': `calc(var(--triangle-height) * ${LOADER_RADIUS_RATIO})`,
  '--center-drop': `calc(var(--triangle-height) * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
  '--turn': `${LOADER_TURN_SECONDS}s`,
  '--cell': `${LOADER_CELL_PX}px`,
  // Traço do glifo de linha do shader: meio-comprimento 0,36 e espessura ~0,07 da célula.
  '--stroke-length': `${(LOADER_CELL_PX * 0.72).toFixed(2)}px`,
  '--stroke-width': `${(LOADER_CELL_PX * 0.14).toFixed(2)}px`,
  '--ink': INK,
}
</script>

<template>
  <div class="ascii-spinner" :style="rootStyle" aria-hidden="true">
    <span
      v-for="(glyph, index) in glyphs"
      :key="index"
      class="ascii-spinner-glyph"
      :style="{ '--x': glyph.x.toFixed(5), '--y': glyph.y.toFixed(5), '--inset': glyph.inset, '--stroke-angle': `${glyph.strokeAngle}deg`, '--delay': `${glyph.delay}s` }"
    />
  </div>
</template>

<style scoped>
.ascii-spinner { position: absolute; inset: 0; pointer-events: none; transition: opacity .3s ease; }
.ascii-spinner-glyph {
  position: absolute;
  left: 50%;
  top: calc(50% + var(--center-drop));
  width: var(--stroke-length);
  height: var(--stroke-width);
  border-radius: var(--stroke-width);
  background: var(--ink);
  --strand: calc(var(--radius) - var(--inset) * var(--cell));
  /* Sem round() (navegador antigo) o traço fica no círculo exato; com ele, na célula da grade. */
  translate: calc(-50% + var(--strand) * var(--x)) calc(-50% + var(--strand) * var(--y));
  translate: calc(-50% + round(nearest, var(--strand) * var(--x), var(--cell))) calc(-50% + round(nearest, var(--strand) * var(--y), var(--cell)));
  rotate: var(--stroke-angle);
  opacity: 0;
  will-change: opacity;
  animation: ascii-spinner-tail var(--turn) linear var(--delay) infinite both;
}
@media (prefers-reduced-motion: reduce) {
  .ascii-spinner { display: none; }
}
</style>
