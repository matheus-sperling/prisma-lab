<script setup lang="ts">
// Loading da abertura da landing: três prismas pequenos, em ASCII como o grande, que se encaixam nas
// pontas dele. Vêm prontos no HTML do servidor (primeiro quadro, em SVG) e, com a página montada, o
// cromo de dentro escorre num canvas, em quadros guardados (loader-glyphs.ts). O ritmo marcado
// disfarça as pausas do navegador enquanto a cena compila. A página chama play() quando o voo já pode
// correr liso; nele só transform e opacity se mexem. 1em é a altura do prisma formado, então as peças
// acompanham a tela.
import {
  LOADER_CENTER_DROP_RATIO,
  LOADER_FLASH_MS,
  LOADER_FLIGHT_MS,
  LOADER_HOLDS,
  LOADER_PIECES,
  LOADER_SILHOUETTE_SCALE,
  LOADER_STAGGER_MS,
  composeIntroTriangleHeightCss,
  composePieceFrames,
  composePieceTransform,
  getPiecePose,
} from '~/utils/prism-loader'
import { GLYPH_FRAME_COUNT, GLYPH_FRAME_MS, GLYPH_TONES, composePieceGlyphs, getGlyphRowCount } from '~/utils/loader-glyphs'

/** Primeiro quadro, do servidor: detalhado no computador e com menos linhas na tela pequena. */
const FIRST_FRAMES = [
  { name: 'regular', rowCount: 54 },
  { name: 'compact', rowCount: 24 },
].map(({ name, rowCount }) => ({ name, cell: 100 / rowCount, paths: composePieceGlyphs(rowCount) }))
const PIECES = LOADER_PIECES.map((_, index) => ({
  '--regular-pose': composePieceTransform(getPiecePose(index, 0, LOADER_HOLDS.regular)),
  '--portrait-pose': composePieceTransform(getPiecePose(index, 0, LOADER_HOLDS.portrait)),
  '--order': index,
}))

const rootStyle = {
  '--prism-height': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_SILHOUETTE_SCALE.toFixed(5)})`,
  '--regular-hold': LOADER_HOLDS.regular.scale,
  '--portrait-hold': LOADER_HOLDS.portrait.scale,
  '--center-drop': `calc(${composeIntroTriangleHeightCss()} * ${LOADER_CENTER_DROP_RATIO.toFixed(5)})`,
}

const assembly = ref<HTMLElement | null>(null)
let animations: Animation[] = []

/** Quadros do cromo já desenhados, iguais para as três peças: cada uma mostra um momento diferente. */
let frames: HTMLCanvasElement[] = []
let flowFrame = 0

function drawFrame(index: number, width: number, height: number, rowCount: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return canvas
  // A moldura de 120 × 105 do SVG, com o centro da peça na origem.
  context.scale(width / 120, height / 105)
  context.translate(60, 69)
  context.lineCap = 'round'
  composePieceGlyphs(rowCount, index).forEach((path, tone) => {
    context.strokeStyle = GLYPH_TONES[tone]!.color
    context.lineWidth = GLYPH_TONES[tone]!.width * 100 / rowCount
    context.stroke(new Path2D(path))
  })
  return canvas
}

/** Faz o cromo escorrer. Cada quadro é desenhado na primeira vez em que aparece e depois só copiado. */
function startFlow() {
  const canvases = [...assembly.value?.querySelectorAll<HTMLCanvasElement>('.prism-loader-canvas') ?? []]
  // offsetHeight ignora o transform: é o tamanho da peça na espera.
  const { offsetWidth, offsetHeight } = canvases[0] ?? { offsetWidth: 0, offsetHeight: 0 }
  if (!offsetHeight) return
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.round(offsetWidth * pixelRatio)
  const height = Math.round(offsetHeight * pixelRatio)
  const rowCount = getGlyphRowCount(offsetHeight * 100 / 105)
  for (const canvas of canvases) {
    canvas.width = width
    canvas.height = height
  }
  const startTime = performance.now()
  let shownStep = -1
  const paint = () => {
    flowFrame = requestAnimationFrame(paint)
    const step = Math.floor((performance.now() - startTime) / GLYPH_FRAME_MS)
    if (step === shownStep) return
    shownStep = step
    canvases.forEach((canvas, order) => {
      const index = (step + Math.round(order * GLYPH_FRAME_COUNT / 3)) % GLYPH_FRAME_COUNT
      frames[index] ??= drawFrame(index, width, height, rowCount)
      const context = canvas.getContext('2d')
      context?.clearRect(0, 0, width, height)
      context?.drawImage(frames[index], 0, 0)
    })
    assembly.value?.classList.add('is-flowing')
  }
  paint()
}

/** Encaixa as peças. Resolve no auge do clarão, quando o cromo da cena pode começar a se espalhar. */
async function play() {
  const root = assembly.value
  if (!root) return
  const isPortrait = getComputedStyle(root).getPropertyValue('--is-portrait').trim() === '1'
  const hold = isPortrait ? LOADER_HOLDS.portrait : LOADER_HOLDS.regular
  const pieces = [...root.querySelectorAll<HTMLElement>('.prism-loader-piece')]
  // A flutuação volta ao lugar durante o recuo, a partir de onde estiver.
  const landings = [...root.querySelectorAll<HTMLElement>('.prism-loader-float')].map((float) => {
    const transform = getComputedStyle(float).transform
    return float.animate([{ transform: transform === 'none' ? 'translateY(0)' : transform }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
  })
  const flights = pieces.map((piece, index) => piece.animate(composePieceFrames(index, hold), {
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
onMounted(() => {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) startFlow()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(flowFrame)
  frames = []
  for (const animation of animations) animation.cancel()
})
</script>

<template>
  <div class="prism-loader" :style="rootStyle" aria-hidden="true">
    <svg class="prism-loader-symbols" width="0" height="0">
      <symbol v-for="frame in FIRST_FRAMES" :id="`prism-loader-${frame.name}`" :key="frame.name" viewBox="-60 -69 120 105">
        <path v-for="(path, tone) in frame.paths" :key="tone" :d="path" fill="none" stroke-linecap="round" :stroke="GLYPH_TONES[tone]!.color" :stroke-width="(GLYPH_TONES[tone]!.width * frame.cell).toFixed(2)" />
      </symbol>
    </svg>
    <div class="prism-loader-center">
      <div ref="assembly" class="prism-loader-assembly">
        <span class="prism-loader-halo" />
        <div v-for="(style, index) in PIECES" :key="index" class="prism-loader-piece" :style="style">
          <div class="prism-loader-float">
            <svg v-for="frame in FIRST_FRAMES" :key="frame.name" class="prism-loader-still" :class="`is-${frame.name}`"><use :href="`#prism-loader-${frame.name}`" /></svg>
            <canvas class="prism-loader-canvas" />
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
.prism-loader-piece { position: absolute; will-change: transform; transform: var(--regular-pose); }
/* A peça é montada já no tamanho da espera e encolhe no voo: ampliar um desenho pequeno o borraria. */
.prism-loader-float { font-size: calc(1em * var(--regular-hold)); }
.prism-loader-still, .prism-loader-canvas, .prism-loader-gap { position: absolute; left: -.3em; width: .6em; height: .525em; }
.prism-loader-still, .prism-loader-canvas { top: -.345em; }
.prism-loader-canvas { opacity: 0; }
.is-flowing .prism-loader-canvas { opacity: 1; }
.is-flowing .prism-loader-still { visibility: hidden; }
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
@container (max-width: 640px) and (orientation: portrait) {
  .prism-loader-assembly { --is-portrait: 1; }
  .prism-loader-piece { transform: var(--portrait-pose); }
  .prism-loader-float { font-size: calc(1em * var(--portrait-hold)); }
}
@keyframes prism-loader-float { from { transform: translateY(-.014em) rotate(-1.5deg); } to { transform: translateY(.014em) rotate(1.5deg); } }
@media (prefers-reduced-motion: reduce) {
  .prism-loader { display: none; }
}
</style>
