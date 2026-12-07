<script setup lang="ts">
// Parada das regras: um gráfico de exemplo desenhado na face do prisma. A página encaixa o SVG no
// triângulo projetado a cada quadro (matrix no estilo) e a timeline da parada acende cada parte junto
// com o chip da regra. Parado (sem JavaScript ou com "reduzir movimento"), já aparece completo.
import { RAY_EXIT_RATIO } from '~/utils/prism-scene/model'
import { RULE_PRICE_BOX, RULE_RSI_BOX, RULE_STAGE_HEIGHT, RULE_STAGE_WIDTH, composeRuleIllustration } from '~/utils/rule-illustration'

const illustration = composeRuleIllustration(RAY_EXIT_RATIO)
const { signalPoint, signalEmaPoint, signalRsiPoint, exitPoint } = illustration
const emaLabelY = Number(illustration.emaPath.split(' ').at(-1))
</script>

<template>
  <div class="rule-overlay" aria-hidden="true">
    <svg :viewBox="`0 0 ${RULE_STAGE_WIDTH} ${RULE_STAGE_HEIGHT}`" :width="RULE_STAGE_WIDTH" :height="RULE_STAGE_HEIGHT">
      <!-- Placa escura atrás dos dois painéis: os traços leem sobre os glifos do vidro. -->
      <g data-rule-chart>
        <rect class="rule-overlay-plate" :x="RULE_PRICE_BOX.left - 6" :y="RULE_PRICE_BOX.top - 6" :width="RULE_PRICE_BOX.right - RULE_PRICE_BOX.left + 12" :height="RULE_PRICE_BOX.bottom - RULE_PRICE_BOX.top + 12" rx="5" />
        <rect class="rule-overlay-plate" :x="RULE_RSI_BOX.left - 6" :y="RULE_RSI_BOX.top - 9" :width="RULE_RSI_BOX.right - RULE_RSI_BOX.left + 12" :height="RULE_RSI_BOX.bottom - RULE_RSI_BOX.top + 13" rx="5" />
      </g>
      <!-- Preço, EMA(50) e a faixa de Bollinger. -->
      <g data-rule-chart>
        <path class="rule-overlay-band" :d="illustration.bandPath" />
        <path class="rule-overlay-ema" :d="illustration.emaPath" pathLength="1" data-rule-draw />
        <path class="rule-overlay-price-halo" :d="illustration.pricePath" />
        <path class="rule-overlay-price" :d="illustration.pricePath" pathLength="1" data-rule-draw />
        <text class="rule-overlay-label is-ema" :x="RULE_PRICE_BOX.right + 3" :y="emaLabelY + 2">EMA(50)</text>
      </g>

      <!-- Painel do RSI com a linha do 30. -->
      <g data-rule-chart>
        <line class="rule-overlay-axis" :x1="RULE_RSI_BOX.left" :x2="RULE_RSI_BOX.right" :y1="RULE_RSI_BOX.bottom" :y2="RULE_RSI_BOX.bottom" />
        <line class="rule-overlay-threshold" :x1="RULE_RSI_BOX.left" :x2="RULE_RSI_BOX.right" :y1="illustration.rsiThresholdY" :y2="illustration.rsiThresholdY" />
        <path class="rule-overlay-rsi" :d="illustration.rsiPath" pathLength="1" data-rule-draw />
        <text class="rule-overlay-label" :x="RULE_RSI_BOX.left" :y="RULE_RSI_BOX.top - 2">RSI(14)</text>
        <text class="rule-overlay-label" :x="RULE_RSI_BOX.right + 3" :y="illustration.rsiThresholdY + 2">30</text>
      </g>

      <!-- Primeira condição: o trecho do RSI abaixo de 30. -->
      <g data-rule-highlight="rsi">
        <path class="rule-overlay-rsi-low" :d="illustration.rsiLowPath" />
        <circle class="rule-overlay-ring" :cx="signalRsiPoint.x" :cy="signalRsiPoint.y" r="3" />
      </g>

      <!-- Segunda condição: o preço acima da EMA na mesma barra. -->
      <g data-rule-highlight="ema">
        <line class="rule-overlay-gap" :x1="signalPoint.x" :x2="signalEmaPoint.x" :y1="signalPoint.y" :y2="signalEmaPoint.y" />
        <circle class="rule-overlay-ring" :cx="signalPoint.x" :cy="signalPoint.y" r="3" />
      </g>

      <!-- Sinal: a compra na barra e o pulso que sai pela face, onde nasce o leque. -->
      <g data-rule-signal>
        <line class="rule-overlay-signal-line" :x1="signalPoint.x" :x2="signalPoint.x" :y1="signalPoint.y + 5" :y2="signalRsiPoint.y - 4" />
        <path class="rule-overlay-signal" :d="`M${signalPoint.x} ${signalPoint.y + 4} l4.5 7.5 h-9 z`" />
        <text class="rule-overlay-label is-signal" :x="signalPoint.x + 7" :y="signalPoint.y + 12">COMPRA</text>
      </g>
      <circle class="rule-overlay-pulse" :cx="exitPoint.x" :cy="exitPoint.y" r="3.2" data-rule-pulse :data-from-x="signalPoint.x" :data-from-y="signalPoint.y" />
    </svg>
  </div>
</template>

<style scoped>
/* Fica na origem do palco; a página escreve o encaixe no triângulo (transform) e a opacidade da parada. */
.rule-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 300px;
  height: 260px;
  transform-origin: 0 0;
  opacity: var(--stage-opacity, 0);
  pointer-events: none;
  will-change: transform, opacity;
}
.rule-overlay svg { display: block; overflow: visible; }
.rule-overlay path, .rule-overlay line, .rule-overlay circle { vector-effect: non-scaling-stroke; fill: none; }
[data-rule-draw] { stroke-dasharray: 1; stroke-dashoffset: 0; }

.rule-overlay-plate { fill: rgb(7 8 10 / .62) !important; stroke: rgb(255 255 255 / .06); stroke-width: 1; vector-effect: non-scaling-stroke; }
.rule-overlay-band { fill: rgb(185 156 245 / .09) !important; stroke: rgb(185 156 245 / .28); stroke-width: 1; }
.rule-overlay-ema { stroke: #86d8f0; stroke-width: 1.4; }
.rule-overlay-price-halo { stroke: rgb(7 8 10 / .75); stroke-width: 5; stroke-linejoin: round; }
.rule-overlay-price { stroke: #eef1f5; stroke-width: 1.6; stroke-linejoin: round; }
.rule-overlay-axis { stroke: rgb(255 255 255 / .14); stroke-width: 1; }
.rule-overlay-threshold { stroke: rgb(255 255 255 / .35); stroke-width: 1; stroke-dasharray: 3 3; }
.rule-overlay-rsi { stroke: rgb(220 226 234 / .7); stroke-width: 1.3; stroke-linejoin: round; }
.rule-overlay-rsi-low { stroke: var(--accent); stroke-width: 2.2; stroke-linejoin: round; }
.rule-overlay-ring { stroke: var(--accent); stroke-width: 1.4; }
.rule-overlay-gap { stroke: var(--accent); stroke-width: 1.6; stroke-dasharray: 2 2; }
.rule-overlay-signal { fill: var(--accent) !important; }
.rule-overlay-signal-line { stroke: rgb(255 255 255 / .18); stroke-width: 1; stroke-dasharray: 2 3; }
.rule-overlay-pulse { fill: #fff !important; stroke: var(--accent); stroke-width: 3; opacity: 0; }
.rule-overlay-label {
  fill: var(--muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: .02em;
  paint-order: stroke;
  stroke: rgb(7 8 10 / .8);
  stroke-width: 2px;
}
.rule-overlay-label.is-ema { fill: #86d8f0; }
.rule-overlay-label.is-signal { fill: var(--accent); font-weight: 600; letter-spacing: .08em; }
</style>
