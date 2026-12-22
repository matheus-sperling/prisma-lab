<script setup lang="ts">
// Loading da abertura da landing: três prismas pequenos, em traços ASCII, que se encaixam nas pontas
// do prisma grande. Vêm prontos no HTML do servidor e ficam parados enquanto a cena compila (ver
// prism-loader.ts): flutuam devagar e os traços de dentro escorrem como metal líquido. É uma tira de
// quadros prontos que anda aos passos: o ritmo marcado disfarça as pausas do navegador. A página chama play() quando o voo já pode correr
// liso. Só transform e opacity se mexem. 1em é a altura do prisma formado, então as peças acompanham a tela sem JavaScript.
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_FLASH_MS,
  LOADER_FLIGHT_MS,
  LOADER_GLYPH_FRAME_COUNT,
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
  { name: 'regular', rowCount: 22, strokeWidth: 0.62 },
  { name: 'compact', rowCount: 9, strokeWidth: 1.7 },
].map(set => ({
  ...set,
  frames: Array.from({ length: LOADER_GLYPH_FRAME_COUNT }, (_, frame) => composePieceGlyphs(set.rowCount, frame)),
}))
/** Cor da luz de cada peça, do meio da paleta do prisma. */
const LIGHT_COLORS = ['#7fe0bb', '#8fa4ff', '#f0a0b4']
const TRIANGLE_POINTS = '0,-66.667 57.735,33.333 -57.735,33.333'
const PIECES = LOADER_PIECES.map((_, index) => ({ transform: composePieceTransform(getPiecePose(index, 0)), '--order': index, '--light': LIGHT_COLORS[index] }))

const rootStyle = {
  '--prism-height': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_SILHOUETTE_SCALE.toFixed(5)})`,
  '--frame-count': LOADER_GLYPH_FRAME_COUNT,
  '--center-drop': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
}

const assembly = ref<HTMLElement | null>(null)
let animations: Animation[] = []

/** Encaixa as peças. Resolve no auge do clarão, quando o cromo da cena pode começar a se espalhar. */
async function play() {
  const root = assembly.value
  if (!root) return
  const pieces = [...root.querySelectorAll<HTMLElement>('.prism-loader-piece')]
  // A flutuação volta ao lugar durante o recuo, a partir de onde estiver.
  const landings = [...root.querySelectorAll<HTMLElement>('.prism-loader-float')].map((float) => {
    const transform = getComputedStyle(float).transform
    return float.animate([{ transform: transform === 'none' ? 'translateY(0)' : transform }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
  })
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
    ...landings,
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
      <symbol v-for="set in GLYPH_SETS" :id="`prism-loader-${set.name}`" :key="set.name" :viewBox="`0 0 ${120 * LOADER_GLYPH_FRAME_COUNT} 105`">
        <g v-for="(levels, frame) in set.frames" :key="frame" :transform="`translate(${120 * frame + 60} 69)`" fill="none" stroke-linecap="round" :stroke-width="set.strokeWidth">
          <path :d="levels[0]" stroke="currentColor" opacity=".4" />
          <path :d="levels[1]" stroke="currentColor" opacity=".75" />
          <path :d="levels[2]" class="prism-loader-shine" />
        </g>
      </symbol>
    </svg>
    <div class="prism-loader-center">
      <div ref="assembly" class="prism-loader-assembly">
        <span class="prism-loader-halo" />
        <div v-for="(style, index) in PIECES" :key="index" class="prism-loader-piece" :style="style">
          <div class="prism-loader-float">
            <svg class="prism-loader-outline" viewBox="-60 -69 120 105"><polygon :points="TRIANGLE_POINTS" /></svg>
            <div class="prism-loader-window">
              <svg v-for="set in GLYPH_SETS" :key="set.name" class="prism-loader-strip" :class="`is-${set.name}`"><use :href="`#prism-loader-${set.name}`" /></svg>
            </div>
          </div>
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
.prism-loader-outline, .prism-loader-window, .prism-loader-gap { position: absolute; left: -.3em; width: .6em; height: .525em; }
.prism-loader-outline { top: -.345em; fill: none; stroke: currentColor; stroke-width: .75; stroke-linejoin: round; }
/* Janela de um quadro sobre a tira: ela pula um quadro por passo. */
.prism-loader-window { top: -.345em; overflow: hidden; }
.prism-loader-strip {
  position: absolute;
  left: 0;
  top: 0;
  width: calc(.6em * var(--frame-count));
  height: 100%;
  will-change: transform;
  animation: prism-loader-flow 1.5s steps(var(--frame-count)) calc(var(--order) * -.5s) infinite;
}
/* O traço mais aceso puxa para a cor da peça (o símbolo herda --light de quem o usa). */
.prism-loader-shine { stroke: color-mix(in srgb, var(--light) 45%, #fff); }
.prism-loader-float { will-change: transform; animation: prism-loader-float 1.9s ease-in-out calc(var(--order) * -1.25s) infinite alternate; }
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
@keyframes prism-loader-flow { to { transform: translateX(-100%); } }
@keyframes prism-loader-float { from { transform: translateY(-.014em) rotate(-2.5deg); } to { transform: translateY(.014em) rotate(2.5deg); } }
@media (prefers-reduced-motion: reduce) {
  .prism-loader { display: none; }
}
</style>
