<script setup lang="ts">
// Sinal de "ao vivo": um prisma em miniatura. A cada preço novo, um feixe branco entra pela esquerda
// e sai aberto nas cores do prisma. Com o mercado parado, ele fica parado.
const props = withDefaults(defineProps<{ isLive: boolean; price?: number; minIntervalMs?: number }>(), {
  price: undefined,
  minIntervalMs: 1500,
})

const RAY_PATHS = ['M18.3 6.6 27.2 3.2', 'M18.9 7.8 27.2 7.8', 'M19.5 9 27.2 12.4']
const PULSE_MS = 640
const signal = ref<SVGSVGElement | null>(null)
let animations: Animation[] = []
let lastPulseTime = -Infinity

/** O traço se desenha entre start e end (frações da passagem), segura um instante e se apaga. */
function drawLine(line: SVGElement, start: number, end: number, fadeStart: number, fadeEnd: number) {
  return line.animate([
    { strokeDashoffset: 1, opacity: 0, offset: 0 },
    { strokeDashoffset: 1, opacity: 0, offset: start },
    { strokeDashoffset: 1, opacity: 1, offset: start, easing: 'cubic-bezier(.16, 1, .3, 1)' },
    { strokeDashoffset: 0, opacity: 1, offset: end },
    { strokeDashoffset: 0, opacity: 1, offset: fadeStart, easing: 'ease-in' },
    { strokeDashoffset: 0, opacity: 0, offset: fadeEnd },
    { strokeDashoffset: 0, opacity: 0, offset: 1 },
  ], PULSE_MS)
}

function pulse() {
  const element = signal.value
  if (!element) return
  stopPulse()
  const beam = element.querySelector<SVGElement>('.live-signal-beam')!
  const glass = element.querySelector<SVGElement>('.live-signal-glass')!
  const rays = [...element.querySelectorAll<SVGElement>('.live-signal-ray')]
  animations = [
    drawLine(beam, .001, .22, .5, .75),
    glass.animate([
      { fillOpacity: .12, offset: 0 },
      { fillOpacity: .12, offset: .16 },
      { fillOpacity: .6, offset: .3 },
      { fillOpacity: .12, offset: 1 },
    ], PULSE_MS),
    ...rays.map((ray, index) => drawLine(ray, .22 + index * .06, .53 + index * .06, .7, 1)),
  ]
}

function stopPulse() {
  for (const animation of animations) animation.cancel()
  animations = []
}

watch(() => props.price, (price, previousPrice) => {
  const now = performance.now()
  if (!shouldPulse({ isLive: props.isLive, price, previousPrice, now, lastPulseTime, minIntervalMs: props.minIntervalMs })) return
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  lastPulseTime = now
  pulse()
})
watch(() => props.isLive, isLive => { if (!isLive) stopPulse() })
onBeforeUnmount(stopPulse)
</script>

<template>
  <svg ref="signal" class="live-signal" :class="{ 'is-live': isLive }" viewBox="0 0 28 14" aria-hidden="true">
    <path class="live-signal-beam" d="M.8 9.4 9 7.6" pathLength="1" />
    <path v-for="path in RAY_PATHS" :key="path" class="live-signal-ray" :d="path" pathLength="1" />
    <path class="live-signal-glass" d="M14 1.4 20.4 12.4H7.6Z" />
  </svg>
</template>

<style scoped>
.live-signal { flex: none; width: 28px; height: 14px; overflow: visible; fill: none; stroke-width: 1.25; stroke-linecap: round; stroke-linejoin: round; }
.live-signal-glass { fill: currentColor; fill-opacity: 0; stroke: currentColor; opacity: .5; transition: opacity .25s ease; }
.is-live .live-signal-glass { fill-opacity: .12; opacity: 1; }
.live-signal-beam, .live-signal-ray { stroke-dasharray: 1; opacity: 0; }
.live-signal-beam { stroke: var(--text); }
/* Tons do meio de --prism, separados o bastante para se distinguir neste tamanho. */
.live-signal-ray:nth-of-type(2) { stroke: #7fe0bb; }
.live-signal-ray:nth-of-type(3) { stroke: #8fa4ff; }
.live-signal-ray:nth-of-type(4) { stroke: #f0a0b4; }
/* Sem movimento, a luz já aparece aberta, parada e suave. */
@media (prefers-reduced-motion: reduce) {
  .is-live :is(.live-signal-beam, .live-signal-ray) { opacity: .7; }
  .live-signal-glass { transition: none; }
}
</style>
