<script setup lang="ts">
// Parada do teste: uma linha do tempo deitada sobre o raio do meio do leque. À esquerda o histórico
// com as marcas do backtest, o "agora" e, à direita, a conta Demo com as ordens e a barra que se
// forma. É ilustração, sem números. A página posiciona e gira o cartão a cada quadro.
import { TEST_NOW_LABEL, TEST_STEPS } from '~/utils/landing-content'
import { TIMELINE_HEIGHT, TIMELINE_WIDTH, composeTestTimeline } from '~/utils/rule-illustration'

defineProps<{ isLive: boolean }>()
const timeline = composeTestTimeline()
const [backtest, experiment] = TEST_STEPS
const liveIndex = timeline.demoCandles.length - 1
</script>

<template>
  <div class="test-timeline" :class="{ 'is-live': isLive }" aria-hidden="true">
    <svg :viewBox="`0 0 ${TIMELINE_WIDTH} ${TIMELINE_HEIGHT}`" :width="TIMELINE_WIDTH" :height="TIMELINE_HEIGHT">
      <text class="test-timeline-label" x="10" y="16" data-timeline-history><tspan class="is-title">{{ backtest!.title }}</tspan> · {{ backtest!.caption }}</text>
      <text class="test-timeline-label" :x="TIMELINE_WIDTH - 10" y="16" text-anchor="end" data-timeline-demo><tspan class="is-title">{{ experiment!.title }}</tspan> · {{ experiment!.caption }}</text>

      <g class="test-timeline-history">
        <g v-for="(candle, index) in timeline.historyCandles" :key="index" data-timeline-candle>
          <line :x1="candle.x" :x2="candle.x" :y1="candle.wickTop" :y2="candle.wickBottom" />
          <rect :x="candle.x - candle.width / 2" :y="candle.bodyTop" :width="candle.width" :height="candle.bodyHeight" :class="{ 'is-up': candle.isUp }" />
        </g>
        <path
          v-for="(mark, index) in timeline.backtestMarks" :key="`mark-${index}`"
          class="test-timeline-mark" :class="`is-${mark.side}`"
          :d="mark.side === 'buy' ? `M${mark.x} ${mark.y - 3} l4 6.5 h-8 z` : `M${mark.x} ${mark.y + 3} l4 -6.5 h-8 z`"
          data-timeline-mark />
      </g>

      <g data-timeline-now>
        <line class="test-timeline-now" :x1="timeline.nowX" :x2="timeline.nowX" y1="24" :y2="TIMELINE_HEIGHT - 14" />
        <text class="test-timeline-now-label" :x="timeline.nowX" :y="TIMELINE_HEIGHT - 4" text-anchor="middle">{{ TEST_NOW_LABEL }}</text>
      </g>

      <g class="test-timeline-demo">
        <g
          v-for="(candle, index) in timeline.demoCandles" :key="index"
          :class="{ 'is-forming': index === liveIndex }"
          :style="{ transformOrigin: `${candle.x}px ${candle.bodyTop + candle.bodyHeight}px` }"
          data-timeline-demo-candle>
          <line :x1="candle.x" :x2="candle.x" :y1="candle.wickTop" :y2="candle.wickBottom" />
          <rect :x="candle.x - candle.width / 2" :y="candle.bodyTop" :width="candle.width" :height="candle.bodyHeight" :class="candle.isUp ? 'is-up' : 'is-down'" />
        </g>
        <g v-for="(order, index) in timeline.demoOrders" :key="`order-${index}`" class="test-timeline-order" :class="`is-${order.side}`" data-timeline-order>
          <circle class="test-timeline-order-ring" :cx="order.x" :cy="order.y" r="5" :style="{ transformOrigin: `${order.x}px ${order.y}px` }" />
          <circle :cx="order.x" :cy="order.y" r="2.6" />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
/* A página escreve a posição e o giro (transform) e a opacidade da parada. */
.test-timeline {
  position: absolute;
  top: 0;
  left: 0;
  width: 440px;
  height: 118px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / .09);
  border-radius: .75rem;
  background: color-mix(in oklab, #0a0b0e 72%, transparent);
  box-shadow: 0 1px 0 rgb(255 255 255 / .08) inset, 0 20px 44px -14px rgb(0 0 0 / .85);
  backdrop-filter: blur(14px) saturate(1.3);
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  opacity: var(--stage-opacity, 0);
  pointer-events: none;
  will-change: transform, opacity;
}
.test-timeline svg { display: block; overflow: visible; }

.test-timeline-label { fill: var(--muted); font-family: var(--font-sans); font-size: 10.5px; }
.test-timeline-label .is-title { fill: var(--text); font-weight: 600; }

.test-timeline-history line { stroke: rgb(255 255 255 / .22); stroke-width: 1; }
.test-timeline-history rect { fill: rgb(255 255 255 / .14); }
.test-timeline-history rect.is-up { fill: rgb(255 255 255 / .3); }
.test-timeline-mark.is-buy { fill: var(--green); }
.test-timeline-mark.is-sell { fill: var(--red); }

.test-timeline-now { stroke: rgb(255 255 255 / .45); stroke-width: 1; stroke-dasharray: 2 3; }
.test-timeline-now-label { fill: var(--text); font-family: var(--font-mono); font-size: 9px; letter-spacing: .08em; text-transform: uppercase; }

.test-timeline-demo line { stroke: rgb(255 255 255 / .45); stroke-width: 1; }
.test-timeline-demo rect.is-up { fill: var(--green); }
.test-timeline-demo rect.is-down { fill: var(--red); }
.test-timeline-order circle { fill: currentColor; }
.test-timeline-order.is-buy { color: var(--green); }
.test-timeline-order.is-sell { color: var(--red); }
.test-timeline-order .test-timeline-order-ring { fill: none; stroke: currentColor; stroke-width: 1; opacity: .6; }

/* Na parada, a barra da Demo que se forma respira e as ordens pulsam devagar. */
@media (prefers-reduced-motion: no-preference) {
  .is-live .is-forming { animation: test-timeline-forming 2.4s ease-in-out infinite; }
  .is-live .test-timeline-order-ring { animation: test-timeline-ring 2.4s ease-out infinite; }
}
@keyframes test-timeline-forming {
  0%, 100% { transform: scaleY(1); }
  50% { transform: scaleY(1.35); }
}
@keyframes test-timeline-ring {
  0% { transform: scale(.6); opacity: .8; }
  100% { transform: scale(1.9); opacity: 0; }
}
</style>
