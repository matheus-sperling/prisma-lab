<script setup lang="ts">
// Loading da abertura da landing: três prismas pequenos, em traços ASCII, que se encaixam nas pontas
// do prisma grande. Vêm prontos no HTML do servidor e ficam parados enquanto a cena compila (ver
// prism-loader.ts); a página chama play() quando o voo já pode correr liso. Só transform e opacity se
// mexem. 1em é a altura do prisma formado, então as peças acompanham a tela sem JavaScript.
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_FLASH_MS,
  LOADER_FLIGHT_MS,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  LOADER_STAGGER_MS,
  composeIntroTriangleHeightCss,
  composePieceFrames,
  composePieceGlyphs,
  composePieceTransform,
  getPiecePose,
} from '~/utils/prism-loader'

/** Linhas de traços por peça: perto da célula da cena no computador, e menos na tela pequena. */
const GLYPH_SETS = [
  { name: 'regular', rowCount: 26, strokeWidth: 0.55 },
  { name: 'compact', rowCount: 9, strokeWidth: 1.7 },
].map(set => ({ ...set, levels: composePieceGlyphs(set.rowCount) }))
const TRIANGLE_POINTS = '0,-66.667 57.735,33.333 -57.735,33.333'
const PIECES = LOADER_PIECES.map((_, index) => ({ transform: composePieceTransform(getPiecePose(index, 0)), '--order': index }))

const rootStyle = {
  '--prism-height': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_SILHOUETTE_SCALE.toFixed(5)})`,
  '--center-drop': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
}

const assembly = ref<HTMLElement | null>(null)
let animations: Animation[] = []

/** Encaixa as peças. Resolve no auge do clarão, quando o cromo da cena pode começar a se espalhar. */
async function play() {
  const root = assembly.value
  if (!root) return
  const pieces = [...root.querySelectorAll<HTMLElement>('.prism-loader-piece')]
  const flights = pieces.map((piece, index) => piece.animate(composePieceFrames(index), {
    duration: LOADER_FLIGHT_MS, delay: index * LOADER_STAGGER_MS, fill: 'both',
  }))
  const impactMs = LOADER_FLIGHT_MS + (pieces.length - 1) * LOADER_STAGGER_MS
  const animate = (selector: string, frames: Keyframe[], duration: number, delay = impactMs) =>
    root.querySelector(selector)!.animate(frames, { duration, delay, fill: 'both' })
  const flash = animate('.prism-loader-gap', [
    { opacity: 0, transform: 'scale(.7)', easing: 'cubic-bezier(.16, 1, .3, 1)' },
    { opacity: 1, transform: 'scale(1)' },
  ], LOADER_FLASH_MS)
  // O branco sai logo, para o cromo aparecer por baixo.
  const flashOut = animate('.prism-loader-gap', [{ opacity: 1 }, { opacity: 0 }], 380, impactMs + LOADER_FLASH_MS)
  flashOut.effect!.updateTiming({ fill: 'forwards' })
  animations = [
    ...flights,
    flash,
    flashOut,
    animate('.prism-loader-halo', [
      { opacity: 0, transform: 'scale(.35)', easing: 'cubic-bezier(.16, 1, .3, 1)' },
      { opacity: 1, transform: 'scale(.8)', offset: 0.22, easing: 'cubic-bezier(.33, 0, .67, 1)' },
      { opacity: 0, transform: 'scale(1.45)' },
    ], 620),
    // O conjunto cede com a batida e volta.
    root.animate([
      { transform: 'scale(1)', easing: 'ease-out' },
      { transform: 'scale(.975)', offset: 0.3, easing: 'cubic-bezier(.34, 1.4, .64, 1)' },
      { transform: 'scale(1)' },
    ], { duration: 240, delay: impactMs }),
  ]
  await flash.finished
}

defineExpose({ play })
onBeforeUnmount(() => { for (const animation of animations) animation.cancel() })
</script>

<template>
  <div class="prism-loader" :style="rootStyle" aria-hidden="true">
    <svg class="prism-loader-symbols" width="0" height="0">
      <symbol v-for="set in GLYPH_SETS" :id="`prism-loader-${set.name}`" :key="set.name" viewBox="-60 -69 120 105">
        <polygon :points="TRIANGLE_POINTS" fill="none" stroke="currentColor" stroke-linejoin="round" :stroke-width="set.strokeWidth * 1.3" />
        <path v-for="(path, level) in set.levels" :key="level" :d="path" fill="none" stroke="currentColor" stroke-linecap="round" :stroke-width="set.strokeWidth" :opacity="[.4, .7, 1][level]" />
      </symbol>
    </svg>
    <div class="prism-loader-center">
      <div ref="assembly" class="prism-loader-assembly">
        <span class="prism-loader-halo" />
        <div v-for="(style, index) in PIECES" :key="index" class="prism-loader-piece" :style="style">
          <svg v-for="set in GLYPH_SETS" :key="set.name" :class="`is-${set.name}`"><use :href="`#prism-loader-${set.name}`" /></svg>
        </div>
        <svg class="prism-loader-gap" viewBox="-60 -36 120 105"><polygon points="0,66.667 57.735,-33.333 -57.735,-33.333" /></svg>
      </div>
    </div>
  </div>
</template>

<style scoped>
.prism-loader { container-type: size; position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.prism-loader-symbols { position: absolute; }
.prism-loader-center { position: absolute; left: 50%; top: calc(50% + var(--center-drop)); font-size: var(--prism-height); }
.prism-loader-assembly { position: absolute; }
/* A moldura do SVG (120 × 105) tem o centro da peça na origem; a peça tem meio prisma de altura. */
.prism-loader-piece { position: absolute; will-change: transform; color: rgb(214 224 240); }
.prism-loader-piece svg, .prism-loader-gap { position: absolute; left: -.3em; width: .6em; height: .525em; }
.prism-loader-piece svg { top: -.345em; animation: prism-loader-breathe 2.8s ease-in-out calc(var(--order) * -.9s) infinite alternate; }
.prism-loader-piece .is-compact { display: none; }
.prism-loader-gap { top: -.18em; fill: #fff; opacity: 0; will-change: transform, opacity; }
/* A luz que abre nas cores do prisma quando o vão acende. */
.prism-loader-halo {
  position: absolute;
  left: -.75em;
  top: -.75em;
  width: 1.5em;
  height: 1.5em;
  opacity: 0;
  background: conic-gradient(from 200deg, #b6ec86, #7fe0bb, #86d8f0, #8fa4ff, #b99cf5, #f0a0b4, #f2cf8a, #b6ec86);
  -webkit-mask-image: radial-gradient(closest-side, rgb(0 0 0 / .75), rgb(0 0 0 / .28) 45%, transparent);
  mask-image: radial-gradient(closest-side, rgb(0 0 0 / .75), rgb(0 0 0 / .28) 45%, transparent);
  will-change: transform, opacity;
}
@container (max-width: 640px) or (max-height: 480px) {
  .prism-loader-piece .is-regular { display: none; }
  .prism-loader-piece .is-compact { display: block; }
}
/* Um brilho lento: se o navegador parar de pintar enquanto compila, a pausa não aparece. */
@keyframes prism-loader-breathe { from { opacity: .7; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .prism-loader { display: none; }
}
</style>
