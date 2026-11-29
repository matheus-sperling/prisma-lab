<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'
import type { Interval } from '#shared/types/lab'
import { compact, percent, price, dateTime, STATUS_LABELS } from '../utils/format'
const market = useMarket(), { state } = useLab()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const showEma = ref(true), showRsi = ref(false)
const intervals: { value: Interval; label: string }[] = [{ value: '1h', label: '1h' }, { value: '4h', label: '4h' }, { value: '1d', label: '1D' }]
const coin = computed(() => PORTFOLIO.find(item => item.symbol === market.symbol.value)!)
const ticker = computed(() => market.quotes.value[market.symbol.value])
const chartReady = computed(() => market.candles.value.length > 0)
const chartFills = computed(() => state.value?.fills.filter(row => row.fill.symbol === market.symbol.value && (!selectedExperiment.value || row.experimentId === selectedExperiment.value)) ?? [])
const chartOrders = computed(() => state.value?.orders.filter(order => order.symbol === market.symbol.value && (!selectedExperiment.value || order.experimentId === selectedExperiment.value)) ?? [])
const chartSignals = computed(() => state.value?.signals.filter(signal => signal.symbol === market.symbol.value && (!selectedExperiment.value || signal.experimentId === selectedExperiment.value)) ?? [])
const pendingStatuses = ['CREATED', 'SENDING', 'NEW', 'PARTIALLY_FILLED', 'UNKNOWN']
const recentMarkers = computed(() => [
  ...chartFills.value.map(row => ({ kind: 'fill' as const, id: row.fill.id, time: row.fill.time, label: row.fill.side === 'BUY' ? 'Compra executada' : 'Venda executada' })),
  ...chartOrders.value.filter(row => pendingStatuses.includes(row.status)).map(row => ({ kind: 'order' as const, id: row.id, time: Date.parse(row.createdAt), label: 'Ordem pendente' })),
  ...chartSignals.value.filter(row => row.decision !== 'HOLD').map(row => ({ kind: 'signal' as const, id: row.id, time: row.candleTime, label: row.decision === 'BUY' ? 'Sinal de compra' : 'Sinal de venda' })),
].sort((a, b) => b.time - a.time).slice(0, 10))
const inspected = ref<{ kind: 'fill' | 'order' | 'signal'; id: string } | null>(null)
const detail = computed(() => {
  const item = inspected.value
  if (!item) return null
  if (item.kind === 'fill') { const row = chartFills.value.find(row => row.fill.id === item.id); return row ? { title: row.fill.side === 'BUY' ? 'Compra executada' : 'Venda executada', time: row.fill.time, price: Number(row.fill.price), quantity: Number(row.fill.quantity), experimentId: row.experimentId, reason: row.reason, status: 'Confirmada na Binance Demo', fee: `${row.fill.commission} ${row.fill.commissionAsset}` } : null }
  if (item.kind === 'order') { const row = chartOrders.value.find(row => row.id === item.id); return row ? { title: row.side === 'BUY' ? 'Ordem de compra' : 'Ordem de venda', time: new Date(row.createdAt).getTime(), price: Number(row.executedQty) ? Number(row.executedQuote) / Number(row.executedQty) : 0, quantity: Number(row.executedQty), experimentId: row.experimentId, reason: row.lastError ?? row.reason, status: STATUS_LABELS[row.status] ?? row.status, fee: 'Aguardando confirmação dos negócios' } : null }
  const row = chartSignals.value.find(row => row.id === item.id); return row ? { title: row.decision === 'BUY' ? 'Sinal de compra' : 'Sinal de venda', time: row.candleTime, price: 0, quantity: 0, experimentId: row.experimentId, reason: row.reason, status: 'Sinal calculado em vela fechada', fee: 'Conforme execução da ordem' } : null
})
const detailContent = useDialogFocus(() => Boolean(detail.value))
function inspect(kind: 'fill' | 'order' | 'signal', id: string) { inspected.value = { kind, id } }
const selectedPosition = computed(() => state.value?.positions.find(position => position.symbol === market.symbol.value && position.experimentId === selectedExperiment.value))
const averagePrice = computed(() => selectedPosition.value && Number(selectedPosition.value.quantity) > 0 ? Number(selectedPosition.value.costBasis) / Number(selectedPosition.value.quantity) : 0)
const symbolOptions = PORTFOLIO.map(item => ({ label: `${item.asset} / USDT`, value: item.symbol }))
const experimentOptions = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(state.value?.experiments ?? []).map(row => ({ label: row.experiment.name, value: row.experiment.id }))])
// Flash curto de verde ou vermelho a cada mudança de preço; a chave reinicia a animação.
const tick = ref<{ dir: 'up' | 'down'; key: number } | null>(null)
watch(() => ticker.value?.price, (next, previous) => {
  if (next === undefined || previous === undefined || next === previous) return
  tick.value = { dir: next > previous ? 'up' : 'down', key: (tick.value?.key ?? 0) + 1 }
})
watch(() => market.symbol.value, () => { tick.value = null })
// Silhueta de candles para o carregamento do gráfico.
const skeleton = Array.from({ length: 42 }, (_, index) => {
  const wave = Math.sin(index / 4.2) * 18 + Math.sin(index / 1.7) * 7
  // Arredondado: Math.sin pode variar na última casa entre servidor e navegador (hidratação).
  return { top: Math.round((38 - wave) * 10) / 10, height: 10 + ((index * 37) % 17) }
})
</script>
<template>
  <section id="grafico" class="panel market-panel" aria-label="Gráfico de mercado">
    <div class="market-header">
      <div class="market-ident">
        <CoinAvatar :asset="coin.asset" />
        <div class="market-pair">
          <AppSelect :model-value="market.symbol.value" :options="symbolOptions" aria-label="Selecionar criptomoeda" class="market-symbol-select" @update:model-value="market.select($event)" />
          <small>{{ coin.name }} · Binance Spot</small>
        </div>
      </div>
      <div class="market-quote">
        <div class="market-price">
          <span :key="tick?.key ?? 0" class="price-value" :class="tick ? `tick-${tick.dir}` : ''">{{ ticker ? price(ticker.price) : '—' }}</span>
          <small>USDT</small>
        </div>
        <span v-if="ticker" class="quote-change">
          <span class="chip" :class="ticker.changePct >= 0 ? 'positive' : 'negative'">
            <UIcon :name="ticker.changePct >= 0 ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />{{ percent(ticker.changePct) }}
          </span>
          <span class="meta-text">em 24h</span>
        </span>
        <span v-else class="meta-text">{{ market.status.value === 'live' ? 'Cotação indisponível' : 'Aguardando cotação' }}</span>
      </div>
    </div>
    <dl class="market-stats">
      <div><dt>Máxima 24h</dt><dd>{{ ticker ? price(ticker.high) : '—' }}</dd></div>
      <div><dt>Mínima 24h</dt><dd>{{ ticker ? price(ticker.low) : '—' }}</dd></div>
      <div><dt>Volume 24h</dt><dd>{{ ticker ? compact(ticker.quoteVolume) : '—' }} <span class="unit">USDT</span></dd></div>
    </dl>
    <div class="chart-toolbar">
      <div class="chart-control-groups">
        <SegmentControl
          :model-value="market.interval.value"
          :options="intervals"
          label="Intervalo do gráfico"
          @update:model-value="market.select(market.symbol.value, $event)"
        />
        <div class="indicator-controls" role="group" aria-label="Indicadores do gráfico">
          <button type="button" class="indicator-toggle" :aria-pressed="showEma" @click="showEma = !showEma">EMA 9 / 21</button>
          <button type="button" class="indicator-toggle" :aria-pressed="showRsi" @click="showRsi = !showRsi">RSI 14</button>
        </div>
      </div>
      <AppSelect v-model="selectedExperiment" :options="experimentOptions" aria-label="Filtrar marcações por experimento" class="chart-experiment-select" />
    </div>
    <div v-if="chartReady && market.error.value" class="notice error-notice m-4" role="status">
      <UIcon name="i-lucide-wifi-off" aria-hidden="true" />
      <span class="notice-message">{{ market.error.value }}</span>
      <button type="button" class="text-link" @click="market.history">Recarregar</button>
    </div>
    <ClientOnly v-if="chartReady">
      <MarketChart :fills="chartFills" :orders="chartOrders" :signals="chartSignals" :show-ema="showEma" :show-rsi="showRsi" :average-price="averagePrice" @inspect="inspect" />
      <template #fallback><div class="market-chart grid place-items-center muted text-sm">Preparando gráfico…</div></template>
    </ClientOnly>
    <div v-else class="market-chart chart-placeholder" :aria-busy="market.loading.value">
      <template v-if="market.loading.value">
        <div class="chart-skeleton" aria-hidden="true">
          <i v-for="(bar, index) in skeleton" :key="index" class="skeleton" :style="{ top: `${bar.top}%`, height: `${bar.height}%` }" />
        </div>
        <p role="status" class="chart-skeleton-label">Carregando histórico de velas…</p>
      </template>
      <div v-else class="grid justify-items-center gap-2">
        <UIcon name="i-lucide-wifi-off" class="text-xl" aria-hidden="true" />
        <p role="status" class="text-sm">{{ market.error.value }}</p>
        <button type="button" class="text-link" @click="market.history">Recarregar gráfico</button>
      </div>
    </div>
    <div class="chart-caption">
      <div class="chart-legend">
        <span class="positive"><UIcon name="i-lucide-triangle" aria-hidden="true" />Compra</span>
        <span class="negative"><UIcon name="i-lucide-triangle" class="rotate-180" aria-hidden="true" />Venda</span>
        <span class="warning"><UIcon name="i-lucide-diamond" aria-hidden="true" />Pendente</span>
        <span v-if="showEma" class="ema-fast"><i aria-hidden="true" />EMA 9</span>
        <span v-if="showEma" class="ema-slow"><i aria-hidden="true" />EMA 21</span>
        <span v-if="showRsi" class="ema-slow"><i aria-hidden="true" />RSI 14</span>
      </div>
      <span>Velas UTC · Horários de Cuiabá</span>
    </div>
    <details v-if="recentMarkers.length" class="chart-markers">
      <summary>Marcações recentes</summary>
      <ul>
        <li v-for="marker in recentMarkers" :key="`${marker.kind}-${marker.id}`">
          <button type="button" class="text-link" @click="inspect(marker.kind, marker.id)">{{ marker.label }}</button>
          <span class="meta-text">{{ dateTime(marker.time) }}</span>
        </li>
      </ul>
    </details>
  </section>
  <UModal :open="Boolean(detail)" :title="detail?.title" :description="detail?.reason" :content="detailContent" @update:open="!$event && (inspected = null)">
    <template #body>
      <template v-if="detail">
        <dl class="detail-list">
          <div class="detail-row"><dt>Experimento</dt><dd>{{ state?.experiments.find(row => row.experiment.id === detail?.experimentId)?.experiment.name ?? '—' }}</dd></div>
          <div class="detail-row"><dt>Horário</dt><dd>{{ dateTime(detail.time) }}</dd></div>
          <div class="detail-row"><dt>Preço confirmado</dt><dd>{{ detail.price ? price(detail.price) + ' USDT' : '—' }}</dd></div>
          <div class="detail-row"><dt>Quantidade executada</dt><dd>{{ detail.quantity ? price(detail.quantity) : '—' }}</dd></div>
          <div class="detail-row"><dt>Taxa</dt><dd>{{ detail.fee }}</dd></div>
        </dl>
        <p class="helper mt-3">{{ detail.status }}</p>
      </template>
    </template>
  </UModal>
</template>
<style scoped>
.market-panel { container-type: inline-size; }
.market-header { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: .75rem 1.25rem; padding: 1.1rem var(--panel-padding) 1rem; }
.market-ident { display: flex; align-items: center; gap: .75rem; min-width: 0; }
.market-pair { min-width: 0; }
.market-pair small { display: block; margin-top: .3rem; padding-inline-start: .1rem; color: var(--faint); font-size: .75rem; }
.market-pair :deep(.market-symbol-select) { width: auto; max-width: 100%; min-height: 2.5rem; padding-block: .3rem; font-size: 1rem; font-weight: 600; letter-spacing: -.01em; }
.market-quote { display: grid; justify-items: end; gap: .35rem; }
.market-price { display: flex; align-items: baseline; gap: .4rem; font-size: 2rem; font-weight: 560; letter-spacing: -.045em; line-height: 1.1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.market-price small { color: var(--faint); font-size: .6875rem; letter-spacing: .06em; font-weight: 560; }
.price-value { border-radius: .375rem; }
.price-value.tick-up { animation: tick-up .9s ease-out; }
.price-value.tick-down { animation: tick-down .9s ease-out; }
@keyframes tick-up { from { color: var(--green); text-shadow: 0 0 18px rgb(120 218 176 / .55); } to { color: var(--text); text-shadow: none; } }
@keyframes tick-down { from { color: var(--red); text-shadow: 0 0 18px rgb(255 154 166 / .5); } to { color: var(--text); text-shadow: none; } }
.quote-change { display: flex; align-items: center; gap: .45rem; }
.quote-change .chip .iconify { font-size: .8125rem; }
.market-stats { display: flex; flex-wrap: wrap; gap: .5rem 0; padding: 0 var(--panel-padding) 1.1rem; }
.market-stats > div { padding-inline: 1.25rem; border-inline-start: 1px solid var(--line-soft); }
.market-stats > div:first-child { padding-inline-start: 0; border: 0; }
.market-stats dt { color: var(--faint); font-size: .6875rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.market-stats dd { margin-top: .25rem; font-family: var(--font-mono); font-size: .875rem; font-variant-numeric: tabular-nums; }
.market-stats .unit { color: var(--faint); font-family: var(--font-sans); font-size: .6875rem; letter-spacing: .04em; }
.chart-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem .95rem; padding: .65rem var(--panel-padding); border-block: 1px solid var(--line); background: rgb(255 255 255 / .012); }
.chart-control-groups, .indicator-controls { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.chart-control-groups { gap: .5rem .75rem; }
.chart-toolbar :deep(.chart-experiment-select) { width: auto; max-width: min(100%, 15rem); min-height: 2.5rem; font-size: .8125rem; }
.indicator-toggle { min-height: 2.75rem; padding: .45rem .7rem; border: 1px solid transparent; border-radius: var(--radius-control); color: var(--muted); font-size: .8125rem; font-weight: 560; transition: background-color .16s, color .16s, border-color .16s; }
.indicator-toggle:hover { color: var(--text); background: var(--hover); }
.indicator-toggle[aria-pressed=true] { color: var(--accent); border-color: var(--accent-line); background: var(--accent-surface); }
.chart-placeholder { position: relative; display: grid; place-items: center; padding: 1rem; color: var(--muted); text-align: center; }
.chart-skeleton { position: absolute; inset: 1.5rem 5.5rem 2.5rem 1.25rem; display: grid; grid-template-columns: repeat(42, minmax(0, 1fr)); gap: 3px; opacity: .8; }
.chart-skeleton i { position: relative; display: block; width: 62%; justify-self: center; border-radius: 2px; }
.chart-skeleton-label { position: relative; padding: .4rem .8rem; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--muted); font-size: .8125rem; }
.chart-caption { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem .9rem; padding: .5rem var(--panel-padding) .9rem; color: var(--faint); font-size: .75rem; }
.chart-legend { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .85rem; }
.chart-legend span { display: inline-flex; align-items: center; gap: .3rem; }
.chart-legend i { width: .8rem; height: 2px; border-radius: 2px; background: currentColor; }
.ema-fast { color: var(--ema-fast); }
.ema-slow { color: var(--ema-slow); }
.chart-markers { padding: 0 var(--panel-padding); border-top: 1px solid var(--line-soft); }
.chart-markers summary { padding: .75rem 0; color: var(--muted); font-size: .875rem; cursor: pointer; }
.chart-markers li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 .65rem; border-top: 1px solid var(--line-soft); }
@media (prefers-reduced-motion: reduce) {
  .price-value.tick-up, .price-value.tick-down { animation: none; }
}
/* Celular: cabeçalho em duas linhas (par / preço), estatísticas em três colunas iguais e a barra
   do gráfico numa linha só, com o filtro de experimento embaixo ocupando a largura. */
@container (max-width: 30rem) {
  .market-header { display: grid; gap: .85rem; padding-bottom: .85rem; }
  .market-ident { gap: .65rem; }
  .market-quote { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .35rem .75rem; }
  .market-price { font-size: 1.75rem; }
  .market-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
  .market-stats > div, .market-stats > div:first-child { min-width: 0; padding: 0; border: 0; }
  .market-stats dt { font-size: .6875rem; letter-spacing: .05em; }
  .market-stats dd { font-size: .8125rem; overflow-wrap: anywhere; }
  .chart-toolbar { gap: .5rem; padding-block: .6rem; }
  .chart-control-groups { flex-wrap: nowrap; justify-content: space-between; width: 100%; gap: .4rem; }
  .chart-control-groups, .indicator-controls { flex-wrap: nowrap; }
  .indicator-toggle { min-height: 2.5rem; padding-inline: .6rem; white-space: nowrap; }
  .chart-toolbar :deep(.segment-control button) { padding-inline: .6rem; }
  .chart-toolbar :deep(.chart-experiment-select) { width: 100%; max-width: 100%; }
  .chart-caption { gap: .35rem .75rem; padding-bottom: .75rem; }
  .chart-legend { gap: .25rem .7rem; }
}
@container (max-width: 22rem) {
  .market-price { font-size: 1.5rem; }
  .indicator-toggle, .chart-toolbar :deep(.segment-control button) { padding-inline: .45rem; }
}
/* Toque: alvos de 44px também na barra compacta do celular (depois das regras de contêiner). */
@media (pointer: coarse) {
  .indicator-toggle { min-height: 2.75rem; }
}
</style>
