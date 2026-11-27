<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'
import type { Interval } from '#shared/types/lab'
import { compact, percent, price, dateTime, STATUS_LABELS } from '../utils/format'
const market = useMarket(), { state } = useLab()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const showEma = ref(true), showRsi = ref(false)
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
function changeSymbol(event: Event) { market.select((event.target as HTMLSelectElement).value) }
</script>
<template>
  <section id="grafico" class="panel market-panel" aria-label="Gráfico de mercado">
    <div class="market-header">
      <div class="market-ident">
        <CoinAvatar :asset="coin.asset" />
        <div class="market-pair">
          <select :value="market.symbol.value" aria-label="Selecionar criptomoeda" class="market-symbol-select" @change="changeSymbol">
            <option v-for="item in PORTFOLIO" :key="item.symbol" :value="item.symbol">{{ item.asset }} / USDT</option>
          </select>
          <small>{{ coin.name }} · Binance Spot</small>
        </div>
      </div>
      <div class="market-quote">
        <div class="market-price">{{ ticker ? price(ticker.price) : '—' }} <small>USDT</small></div>
        <span v-if="ticker" class="quote-change" :class="ticker.changePct >= 0 ? 'positive' : 'negative'">
          <UIcon :name="ticker.changePct >= 0 ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
          {{ percent(ticker.changePct) }} <span class="muted">em 24h</span>
        </span>
        <span v-else class="meta-text">{{ market.status.value === 'live' ? 'Cotação indisponível' : 'Aguardando cotação' }}</span>
      </div>
    </div>
    <dl class="market-stats">
      <div><dt>Máxima 24h</dt><dd>{{ ticker ? price(ticker.high) : '—' }}</dd></div>
      <div><dt>Mínima 24h</dt><dd>{{ ticker ? price(ticker.low) : '—' }}</dd></div>
      <div><dt>Volume 24h</dt><dd>{{ ticker ? compact(ticker.quoteVolume) : '—' }} <span class="meta-text">USDT</span></dd></div>
    </dl>
    <div class="chart-toolbar">
      <div class="chart-control-groups">
        <div class="segment-control" role="group" aria-label="Intervalo do gráfico">
          <button
            v-for="timeframe in (['1h', '4h', '1d'] as Interval[])"
            :key="timeframe"
            type="button"
            :aria-pressed="market.interval.value === timeframe"
            @click="market.select(market.symbol.value, timeframe)"
          >{{ timeframe === '1d' ? '1D' : timeframe }}</button>
        </div>
        <div class="indicator-controls" role="group" aria-label="Indicadores do gráfico">
          <button type="button" class="indicator-toggle" :aria-pressed="showEma" @click="showEma = !showEma">EMA 9 / 21</button>
          <button type="button" class="indicator-toggle" :aria-pressed="showRsi" @click="showRsi = !showRsi">RSI 14</button>
        </div>
      </div>
      <select v-model="selectedExperiment" aria-label="Filtrar marcações por experimento" class="chart-experiment-select">
        <option value="">Todos os experimentos</option>
        <option v-for="row in state?.experiments" :key="row.experiment.id" :value="row.experiment.id">{{ row.experiment.name }}</option>
      </select>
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
      <p v-if="market.loading.value" role="status" class="text-sm">Carregando histórico de velas…</p>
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
.market-header { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: .75rem 1.25rem; padding: 1rem var(--panel-padding) .9rem; }
.market-ident { display: flex; align-items: start; gap: .7rem; min-width: 0; }
.market-ident > .coin-avatar { margin-top: .3rem; }
.market-pair { min-width: 0; }
.market-pair small { display: block; margin-top: .3rem; color: var(--muted); font-size: .8125rem; }
.market-symbol-select { width: auto; max-width: 100%; padding-block: .35rem; font-size: .9375rem; font-weight: 630; }
.market-quote { display: grid; justify-items: end; }
.market-price { font-size: 1.875rem; font-weight: 660; letter-spacing: -.03em; line-height: 1.2; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.market-price small { color: var(--muted); font-size: .75rem; letter-spacing: 0; font-weight: 550; }
.quote-change { display: flex; align-items: center; gap: .3rem; font-size: .8125rem; font-variant-numeric: tabular-nums; margin-top: .2rem; }
.market-stats { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; padding: 0 var(--panel-padding) 1rem; }
.market-stats dt { color: var(--muted); font-size: .75rem; }
.market-stats dd { font-size: .875rem; font-variant-numeric: tabular-nums; margin-top: .15rem; }
.chart-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem .95rem; padding: .6rem var(--panel-padding); border-block: 1px solid var(--line); }
.chart-control-groups, .indicator-controls { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.chart-control-groups { gap: .5rem .75rem; }
.chart-experiment-select { width: auto; max-width: min(100%, 15rem); font-size: .875rem; }
.indicator-toggle { min-height: 2.75rem; padding: .45rem .5rem; border-radius: .4rem; color: var(--muted); font-size: .8125rem; font-weight: 580; }
.indicator-toggle:hover { color: var(--text); background: var(--panel-raised); }
.indicator-toggle[aria-pressed=true] { color: var(--accent); background: var(--accent-surface); }
.chart-placeholder { display: grid; place-items: center; padding: 1rem; color: var(--muted); text-align: center; }
.chart-caption { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem .9rem; padding: .45rem var(--panel-padding) .875rem; color: var(--faint); font-size: .75rem; }
.chart-legend { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .75rem; }
.chart-legend span { display: inline-flex; align-items: center; gap: .25rem; }
.chart-legend i { width: .7rem; height: 2px; background: currentColor; }
.ema-fast { color: var(--ema-fast); }
.ema-slow { color: var(--ema-slow); }
.chart-markers { padding: 0 var(--panel-padding); border-top: 1px solid var(--line); }
.chart-markers summary { padding: .75rem 0; color: var(--muted); font-size: .875rem; cursor: pointer; }
.chart-markers li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 .65rem; border-top: 1px solid var(--line); }
@container (max-width: 30rem) {
  .market-quote { justify-items: start; }
  .chart-experiment-select { max-width: 100%; }
}
@container (max-width: 24rem) {
  .market-header { display: grid; }
  .market-price { font-size: 1.65rem; }
  .market-stats { gap: .6rem .8rem; }
}
</style>
