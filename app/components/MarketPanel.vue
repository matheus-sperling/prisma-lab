<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'
import type { Interval } from '#shared/types/lab'
import { formatCompact, formatPercent, formatPrice, formatDateTime, STATUS_LABELS } from '../utils/format'
const market = useMarket(), { state } = useLab()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const showEma = ref(true), showRsi = ref(false)
const intervals: { value: Interval; label: string }[] = [{ value: '1h', label: '1h' }, { value: '4h', label: '4h' }, { value: '1d', label: '1D' }]
const coin = computed(() => PORTFOLIO.find(item => item.symbol === market.symbol.value)!)
const ticker = computed(() => market.tickers.value[market.symbol.value])
const isChartReady = computed(() => market.candles.value.length > 0)
const chartFills = computed(() => state.value?.fills.filter(row => row.fill.symbol === market.symbol.value && (!selectedExperiment.value || row.experimentId === selectedExperiment.value)) ?? [])
const chartOrders = computed(() => state.value?.orders.filter(order => order.symbol === market.symbol.value && (!selectedExperiment.value || order.experimentId === selectedExperiment.value)) ?? [])
const chartSignals = computed(() => state.value?.signals.filter(signal => signal.symbol === market.symbol.value && (!selectedExperiment.value || signal.experimentId === selectedExperiment.value)) ?? [])
const PENDING_STATUSES = ['CREATED', 'SENDING', 'NEW', 'PARTIALLY_FILLED', 'UNKNOWN']
const recentMarkers = computed(() => [
  ...chartFills.value.map(row => ({ type: 'execution' as const, id: row.fill.id, time: row.fill.time, label: row.fill.side === 'BUY' ? 'Compra executada' : 'Venda executada' })),
  ...chartOrders.value.filter(row => PENDING_STATUSES.includes(row.status)).map(row => ({ type: 'order' as const, id: row.id, time: Date.parse(row.createdAt), label: 'Ordem pendente' })),
  ...chartSignals.value.filter(row => row.decision !== 'HOLD').map(row => ({ type: 'signal' as const, id: row.id, time: row.candleTime, label: row.decision === 'BUY' ? 'Sinal de compra' : 'Sinal de venda' })),
].sort((a, b) => b.time - a.time).slice(0, 10))
const inspected = ref<{ type: 'execution' | 'order' | 'signal'; id: string } | null>(null)
const detail = computed(() => {
  const item = inspected.value
  if (!item) return null
  if (item.type === 'execution') { const row = chartFills.value.find(row => row.fill.id === item.id); return row ? { title: row.fill.side === 'BUY' ? 'Compra executada' : 'Venda executada', time: row.fill.time, price: Number(row.fill.price), quantity: Number(row.fill.quantity), experimentId: row.experimentId, reason: row.reason, status: 'Confirmada na Binance Demo', fee: `${row.fill.commission} ${row.fill.commissionAsset}` } : null }
  if (item.type === 'order') { const row = chartOrders.value.find(row => row.id === item.id); return row ? { title: row.side === 'BUY' ? 'Ordem de compra' : 'Ordem de venda', time: new Date(row.createdAt).getTime(), price: Number(row.executedQuantity) ? Number(row.executedQuoteAmount) / Number(row.executedQuantity) : 0, quantity: Number(row.executedQuantity), experimentId: row.experimentId, reason: row.lastError ?? row.reason, status: STATUS_LABELS[row.status] ?? row.status, fee: 'Aguardando confirmação dos negócios' } : null }
  const row = chartSignals.value.find(row => row.id === item.id); return row ? { title: row.decision === 'BUY' ? 'Sinal de compra' : 'Sinal de venda', time: row.candleTime, price: 0, quantity: 0, experimentId: row.experimentId, reason: row.reason, status: 'Sinal calculado em vela fechada', fee: 'Conforme execução da ordem' } : null
})
const detailContent = useDialogFocus(() => Boolean(detail.value))
function inspect(type: 'execution' | 'order' | 'signal', id: string) { inspected.value = { type, id } }
const selectedPosition = computed(() => state.value?.positions.find(position => position.symbol === market.symbol.value && position.experimentId === selectedExperiment.value))
const averagePrice = computed(() => selectedPosition.value && Number(selectedPosition.value.quantity) > 0 ? Number(selectedPosition.value.costBasis) / Number(selectedPosition.value.quantity) : 0)
const symbolOptions = PORTFOLIO.map(item => ({ label: `${item.asset} / USDT`, value: item.symbol }))
const experimentOptions = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(state.value?.experiments ?? []).map(row => ({ label: row.experiment.name, value: row.experiment.id }))])
// Flash curto de verde ou vermelho a cada mudança de preço; a chave reinicia a animação.
const step = ref<{ direction: 'up' | 'down'; key: number } | null>(null)
watch(() => ticker.value?.price, (next, previous) => {
  if (next === undefined || previous === undefined || next === previous) return
  step.value = { direction: next > previous ? 'up' : 'down', key: (step.value?.key ?? 0) + 1 }
})
watch(() => market.symbol.value, () => { step.value = null })
// Silhueta de candles para o carregamento do gráfico.
const skeleton = Array.from({ length: 42 }, (_, index) => {
  const addRipple = Math.sin(index / 4.2) * 18 + Math.sin(index / 1.7) * 7
  // Arredondado: Math.sin pode variar na última casa entre servidor e navegador (hidratação).
  return { top: Math.round((38 - addRipple) * 10) / 10, height: 10 + ((index * 37) % 17) }
})
</script>
<template>
  <section id="grafico" class="panel market-panel" aria-label="Gráfico de mercado">
    <div class="market-header">
      <div class="market-identity">
        <CoinAvatar :asset="coin.asset" />
        <div class="market-pair">
          <AppSelect :model-value="market.symbol.value" :options="symbolOptions" aria-label="Selecionar criptomoeda" class="market-symbol-select" @update:model-value="market.select($event)" />
          <small>{{ coin.name }} · Binance Spot</small>
        </div>
      </div>
      <div class="market-ticker">
        <div class="market-price">
          <span :key="step?.key ?? 0" class="price-value" :class="step ? `change-${step.direction}` : ''">{{ ticker ? formatPrice(ticker.price) : '—' }}</span>
          <small>USDT</small>
        </div>
        <span v-if="ticker" class="ticker-change">
          <span class="card-sheet" :class="ticker.changePercent >= 0 ? 'positive' : 'negative'">
            <UIcon :name="ticker.changePercent >= 0 ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />{{ formatPercent(ticker.changePercent) }}
          </span>
          <span class="meta-text">em 24h</span>
        </span>
        <span v-else class="meta-text">{{ market.status.value === 'live' ? 'Cotação indisponível' : 'Aguardando cotação' }}</span>
      </div>
    </div>
    <dl class="market-stats">
      <div><dt>Máxima 24h</dt><dd>{{ ticker ? formatPrice(ticker.high) : '—' }}</dd></div>
      <div><dt>Mínima 24h</dt><dd>{{ ticker ? formatPrice(ticker.low) : '—' }}</dd></div>
      <div><dt>Volume 24h</dt><dd>{{ ticker ? formatCompact(ticker.quoteVolume) : '—' }} <span class="unit">USDT</span></dd></div>
    </dl>
    <div class="chart-toolbar">
      <div class="chart-control-groups">
        <SegmentedControl
          :model-value="market.interval.value"
          :options="intervals"
          label="Intervalo do gráfico"
          @update:model-value="market.select(market.symbol.value, $event)" />
        <div class="indicator-controls" role="group" aria-label="Indicadores do gráfico">
          <button type="button" class="indicator-toggle" :aria-pressed="showEma" @click="showEma = !showEma">EMA 9 / 21</button>
          <button type="button" class="indicator-toggle" :aria-pressed="showRsi" @click="showRsi = !showRsi">RSI 14</button>
        </div>
      </div>
      <AppSelect v-model="selectedExperiment" :options="experimentOptions" aria-label="Filtrar marcações por experimento" class="chart-experiment-select" />
    </div>
    <div v-if="isChartReady && market.error.value" class="notice notice-error m-4" role="status">
      <UIcon name="i-lucide-wifi-off" aria-hidden="true" />
      <span class="notice-message">{{ market.error.value }}</span>
      <button type="button" class="text-link" @click="market.loadHistory">Recarregar</button>
    </div>
    <ClientOnly v-if="isChartReady">
      <MarketChart :fills="chartFills" :orders="chartOrders" :signals="chartSignals" :show-ema="showEma" :show-rsi="showRsi" :average-price="averagePrice" @inspect="inspect" />
      <template #fallback><div class="market-chart grid place-items-center muted text-sm">Preparando gráfico…</div></template>
    </ClientOnly>
    <div v-else class="market-chart chart-area" :aria-busy="market.isLoading.value">
      <template v-if="market.isLoading.value">
        <div class="chart-skeleton" aria-hidden="true">
          <i v-for="(bar, index) in skeleton" :key="index" class="skeleton" :style="{ top: `${bar.top}%`, height: `${bar.height}%` }" />
        </div>
        <p role="status" class="chart-skeleton-label">Carregando histórico de velas…</p>
      </template>
      <div v-else class="grid justify-items-center gap-2">
        <UIcon name="i-lucide-wifi-off" class="text-xl" aria-hidden="true" />
        <p role="status" class="text-sm">{{ market.error.value }}</p>
        <button type="button" class="text-link" @click="market.loadHistory">Recarregar gráfico</button>
      </div>
    </div>
    <div class="chart-footer">
      <div class="chart-legend">
        <span class="positive"><UIcon name="i-lucide-triangle" aria-hidden="true" />Compra</span>
        <span class="negative"><UIcon name="i-lucide-triangle" class="rotate-180" aria-hidden="true" />Venda</span>
        <span class="alert"><UIcon name="i-lucide-diamond" aria-hidden="true" />Pendente</span>
        <span v-if="showEma" class="fast-ema"><i aria-hidden="true" />EMA 9</span>
        <span v-if="showEma" class="slow-ema"><i aria-hidden="true" />EMA 21</span>
        <span v-if="showRsi" class="slow-ema"><i aria-hidden="true" />RSI 14</span>
      </div>
      <span class="inline-facts"><span>Velas UTC</span><span>Horários de Cuiabá</span></span>
    </div>
    <details v-if="recentMarkers.length" class="chart-markers">
      <summary>Marcações recentes</summary>
      <ul>
        <li v-for="marker in recentMarkers" :key="`${marker.type}-${marker.id}`">
          <button type="button" class="text-link" @click="inspect(marker.type, marker.id)">{{ marker.label }}</button>
          <span class="meta-text">{{ formatDateTime(marker.time) }}</span>
        </li>
      </ul>
    </details>
  </section>
  <UModal :open="Boolean(detail)" :title="detail?.title" :description="detail?.reason" :content="detailContent" @update:open="!$event && (inspected = null)">
    <template #body>
      <template v-if="detail">
        <dl class="detail-list">
          <div class="detail-row"><dt>Experimento</dt><dd>{{ state?.experiments.find(row => row.experiment.id === detail?.experimentId)?.experiment.name ?? '—' }}</dd></div>
          <div class="detail-row"><dt>Horário</dt><dd>{{ formatDateTime(detail.time) }}</dd></div>
          <div class="detail-row"><dt>Preço confirmado</dt><dd>{{ detail.price ? formatPrice(detail.price) + ' USDT' : '—' }}</dd></div>
          <div class="detail-row"><dt>Quantidade executada</dt><dd>{{ detail.quantity ? formatPrice(detail.quantity) : '—' }}</dd></div>
          <div class="detail-row"><dt>Taxa</dt><dd>{{ detail.fee }}</dd></div>
        </dl>
        <p class="help mt-3">{{ detail.status }}</p>
      </template>
    </template>
  </UModal>
</template>
<style scoped>
.market-panel { container-type: inline-size; }
.market-header { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: .75rem 1.25rem; padding: 1.1rem var(--panel-gap) 1rem; }
.market-identity { display: flex; align-items: center; gap: .75rem; min-width: 0; }
.market-pair { min-width: 0; }
.market-pair small { display: block; margin-top: .3rem; padding-inline-start: .1rem; color: var(--dimmed); font-size: .75rem; }
.market-pair :deep(.market-symbol-select) { width: auto; max-width: 100%; min-height: 2.5rem; padding-block: .3rem; font-size: 1rem; font-weight: 600; letter-spacing: -.01em; }
.market-ticker { display: grid; justify-items: end; gap: .35rem; }
.market-price { display: flex; align-items: baseline; gap: .4rem; font-size: 2rem; font-weight: 560; letter-spacing: -.045em; line-height: 1.1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.market-price small { color: var(--dimmed); font-size: .6875rem; letter-spacing: .06em; font-weight: 560; }
.price-value { border-radius: .375rem; }
.price-value.change-up { animation: change-up .9s ease-out; }
.price-value.change-down { animation: change-down .9s ease-out; }
@keyframes change-up { from { color: var(--green); text-shadow: 0 0 18px rgb(120 218 176 / .55); } to { color: var(--text); text-shadow: none; } }
@keyframes change-down { from { color: var(--red); text-shadow: 0 0 18px rgb(255 154 166 / .5); } to { color: var(--text); text-shadow: none; } }
.ticker-change { display: flex; align-items: center; gap: .45rem; }
.ticker-change .card-sheet .iconify { font-size: .8125rem; }
.market-stats { display: flex; flex-wrap: wrap; gap: .5rem 0; padding: 0 var(--panel-gap) 1.1rem; }
.market-stats > div { padding-inline: 1.25rem; border-inline-start: 1px solid var(--soft-line); }
.market-stats > div:first-child { padding-inline-start: 0; border: 0; }
.market-stats dt { color: var(--dimmed); font-size: .6875rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.market-stats dd { margin-top: .25rem; font-family: var(--font-mono); font-size: .875rem; font-variant-numeric: tabular-nums; }
.market-stats .unit { color: var(--dimmed); font-family: var(--font-sans); font-size: .6875rem; letter-spacing: .04em; }
.chart-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem .95rem; padding: .65rem var(--panel-gap); border-block: 1px solid var(--line); background: rgb(255 255 255 / .012); }
.chart-control-groups, .indicator-controls { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.chart-control-groups { gap: .5rem .75rem; }
.chart-toolbar :deep(.chart-experiment-select) { width: auto; max-width: min(100%, 15rem); min-height: 2.5rem; font-size: .8125rem; }
.indicator-toggle { min-height: 2.75rem; padding: .45rem .7rem; border: 1px solid transparent; border-radius: var(--control-radius); color: var(--muted); font-size: .8125rem; font-weight: 560; transition: background-color .16s, color .16s, border-color .16s; }
.indicator-toggle:hover { color: var(--text); background: var(--highlight); }
.indicator-toggle[aria-pressed=true] { color: var(--accent); border-color: var(--accent-line); background: var(--accent-surface); }
.chart-area { position: relative; display: grid; place-items: center; padding: 1rem; color: var(--muted); text-align: center; }
.chart-skeleton { position: absolute; inset: 1.5rem 5.5rem 2.5rem 1.25rem; display: grid; grid-template-columns: repeat(42, minmax(0, 1fr)); gap: 3px; opacity: .8; }
.chart-skeleton i { position: relative; display: block; width: 62%; justify-self: center; border-radius: 2px; }
.chart-skeleton-label { position: relative; padding: .4rem .8rem; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--muted); font-size: .8125rem; }
.chart-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem .9rem; padding: .5rem var(--panel-gap) .9rem; color: var(--dimmed); font-size: .75rem; }
.chart-legend { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .85rem; }
.chart-legend span { display: inline-flex; align-items: center; gap: .3rem; }
.chart-legend i { width: .8rem; height: 2px; border-radius: 2px; background: currentColor; }
.fast-ema { color: var(--fast-ema); }
.slow-ema { color: var(--slow-ema); }
.chart-markers { padding: 0 var(--panel-gap); border-top: 1px solid var(--soft-line); }
.chart-markers summary { padding: .75rem 0; color: var(--muted); font-size: .875rem; cursor: pointer; }
.chart-markers li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 .65rem; border-top: 1px solid var(--soft-line); }
/* Celular: cabeçalho em duas linhas (par / preço), estatísticas em três colunas iguais e a barra
   do gráfico numa linha só, com o filtro de experimento embaixo ocupando a largura. */
@container (max-width: 30rem) {
  .market-header { display: grid; gap: .85rem; padding-bottom: .85rem; }
  .market-identity { gap: .65rem; }
  .market-ticker { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .35rem .75rem; }
  .market-price { font-size: 1.75rem; }
  .market-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
  .market-stats > div, .market-stats > div:first-child { min-width: 0; padding: 0; border: 0; }
  .market-stats dt { font-size: .6875rem; letter-spacing: .05em; }
  .market-stats dd { font-size: .8125rem; overflow-wrap: anywhere; }
  .chart-toolbar { gap: .5rem; padding-block: .6rem; }
  .chart-control-groups { flex-wrap: nowrap; justify-content: space-between; width: 100%; gap: .4rem; }
  .chart-control-groups, .indicator-controls { flex-wrap: nowrap; }
  .indicator-toggle { min-height: 2.5rem; padding-inline: .6rem; white-space: nowrap; }
  .chart-toolbar :deep(.segmented-control button) { padding-inline: .6rem; }
  .chart-toolbar :deep(.chart-experiment-select) { width: 100%; max-width: 100%; }
  .chart-footer { gap: .35rem .75rem; padding-bottom: .75rem; }
  .chart-legend { gap: .25rem .7rem; }
}
@container (max-width: 22rem) {
  .market-price { font-size: 1.5rem; }
  .indicator-toggle, .chart-toolbar :deep(.segmented-control button) { padding-inline: .45rem; }
}
/* Toque: alvos de 44px também na barra compacta do celular (depois das regras de contêiner). */
@media (pointer: coarse) {
  .indicator-toggle { min-height: 2.75rem; }
}
</style>
