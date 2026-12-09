<script setup lang="ts">
// Círculo de pontos em ASCII da abertura da landing. Vem pronto no HTML do servidor e gira só com
// CSS (opacidade em degraus, que o navegador anima fora do JavaScript): não trava enquanto o
// three.js baixa e a cena compila. Cada ponto tem as três camadas de tamanho empilhadas; a
// animação acende só a do degrau atual. O centro e o raio batem com o prisma da abertura, que
// depois nasce destes mesmos pontos (uAssemble no shader do prisma). O círculo fica no círculo
// inscrito do triângulo, para os glifos nascerem exatamente sobre os pontos dentro da face.
import {
  LOADER_CELL_PX,
  LOADER_CENTER_DROP_RATIO,
  LOADER_DOT_COUNT,
  LOADER_RADIUS_RATIO,
  LOADER_TURN_SECONDS,
  composeIntroTriangleHeightCss,
  composeSpinnerCluster,
  composeSpinnerKeyframes,
  type SpinnerDotSize,
} from '~/utils/ascii-loader'

// dotOpacities: na transformação, a opacidade de cada ponto (apaga quando solta os glifos).
const props = defineProps<{ dotOpacities?: readonly number[] }>()

const SIZES: SpinnerDotSize[] = ['large', 'medium', 'small']
const INK = 'rgb(206 218 235)'
/** Largura de cada camada em células: a maior tem 5 × 5. */
const LAYER_CELLS = 5

const layers = SIZES.map(size => ({
  size,
  glyphs: composeSpinnerCluster(size).map(glyph => ({
    ...glyph,
    x: (glyph.column + LAYER_CELLS / 2) * LOADER_CELL_PX,
    y: (glyph.row + LAYER_CELLS / 2) * LOADER_CELL_PX,
  })),
}))
const dots = Array.from({ length: LOADER_DOT_COUNT }, (_, index) => ({
  angle: (index / LOADER_DOT_COUNT) * 360,
  // O ponto `index` é a cabeça no degrau `index` de cada volta (sentido horário a partir do topo).
  delay: (index / LOADER_DOT_COUNT - 1) * LOADER_TURN_SECONDS,
}))
const layerSize = LAYER_CELLS * LOADER_CELL_PX
const plusHalf = LOADER_CELL_PX * 0.36

useHead({
  style: [{
    key: 'ascii-spinner-keyframes',
    innerHTML: SIZES.map(size => `@keyframes ascii-spinner-${size} { ${composeSpinnerKeyframes(size)} }`).join('\n'),
  }],
})

const rootStyle = {
  '--triangle-height': composeIntroTriangleHeightCss(),
  '--radius': `calc(var(--triangle-height) * ${LOADER_RADIUS_RATIO})`,
  '--center-drop': `calc(var(--triangle-height) * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
  '--turn': `${LOADER_TURN_SECONDS}s`,
}
</script>

<template>
  <div class="ascii-spinner" :style="rootStyle" aria-hidden="true">
    <div v-for="(dot, index) in dots" :key="index" class="ascii-spinner-dot" :style="{ '--angle': `${dot.angle}deg`, '--delay': `${dot.delay}s`, opacity: props.dotOpacities?.[index] }">
      <svg
        v-for="layer in layers"
        :key="layer.size"
        class="ascii-spinner-layer"
        :class="`is-${layer.size}`"
        :width="layerSize"
        :height="layerSize"
        :viewBox="`0 0 ${layerSize} ${layerSize}`"
      >
        <template v-for="glyph in layer.glyphs" :key="`${glyph.column}:${glyph.row}`">
          <path
            v-if="glyph.glyph === '+'"
            :d="`M${glyph.x - plusHalf} ${glyph.y}h${plusHalf * 2}M${glyph.x} ${glyph.y - plusHalf}v${plusHalf * 2}`"
            :stroke="INK"
            :stroke-width="LOADER_CELL_PX * 0.13"
          />
          <circle v-else :cx="glyph.x" :cy="glyph.y" :r="LOADER_CELL_PX * (0.07 + 0.27 * glyph.size)" :fill="INK" />
        </template>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.ascii-spinner { position: absolute; inset: 0; pointer-events: none; transition: opacity .3s ease; }
.ascii-spinner-dot {
  position: absolute;
  left: 50%;
  top: calc(50% + var(--center-drop));
  translate: -50% -50%;
  transform: rotate(var(--angle)) translateY(calc(-1 * var(--radius))) rotate(calc(-1 * var(--angle)));
}
.ascii-spinner-layer {
  display: block;
  opacity: 0;
  will-change: opacity;
  animation: var(--turn) step-end var(--delay) infinite both;
}
.ascii-spinner-layer + .ascii-spinner-layer { position: absolute; inset: 0; }
.ascii-spinner-layer.is-large { animation-name: ascii-spinner-large; }
.ascii-spinner-layer.is-medium { animation-name: ascii-spinner-medium; }
.ascii-spinner-layer.is-small { animation-name: ascii-spinner-small; }
@media (prefers-reduced-motion: reduce) {
  .ascii-spinner { display: none; }
}
</style>
