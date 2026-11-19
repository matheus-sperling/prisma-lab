<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'
import type { Interval } from '#shared/types/lab'
import { compact, percent, price, dateTime } from '../utils/format'
import { STATUS_LABELS } from '../utils/format'
const market = useMarket(), { state } = useLab()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const showEma = ref(true), showRsi = ref(false)
const coin = computed(() => PORTFOLIO.find(item => item.symbol === market.symbol.value)!)
const ticker = computed(() => market.quotes.value[market.symbol.value])
const chartReady = computed(() => market.candles.value.length > 0)
const chartFills = computed(() => state.value?.fills.filter(row => row.fill.symbol === market.symbol.value && (!selectedExperiment.value || row.experimentId === selectedExperiment.value)) ?? [])
const chartOrders = computed(() => state.value?.orders.filter(order => order.symbol === market.symbol.value && (!selectedExperiment.value || order.experimentId === selectedExperiment.value)) ?? [])
const chartSignals = computed(() => state.value?.signals.filter(signal => signal.symbol === market.symbol.value && (!selectedExperiment.value || signal.experimentId === selectedExperiment.value)) ?? [])
const inspected = ref<{ kind: 'fill' | 'order' | 'signal'; id: string } | null>(null)
const detail = computed(() => {
  const item = inspected.value
  if (!item) return null
  if (item.kind === 'fill') { const row = chartFills.value.find(row => row.fill.id === item.id); return row ? { title: row.fill.side === 'BUY' ? 'Compra executada' : 'Venda executada', time: row.fill.time, price: Number(row.fill.price), quantity: Number(row.fill.quantity), experimentId: row.experimentId, reason: row.reason, status: 'Confirmada na Binance Demo', fee: `${row.fill.commission} ${row.fill.commissionAsset}` } : null }
  if (item.kind === 'order') { const row = chartOrders.value.find(row => row.id === item.id); return row ? { title: row.side === 'BUY' ? 'Ordem de compra' : 'Ordem de venda', time: new Date(row.createdAt).getTime(), price: Number(row.executedQty) ? Number(row.executedQuote) / Number(row.executedQty) : 0, quantity: Number(row.executedQty), experimentId: row.experimentId, reason: row.lastError ?? row.reason, status: STATUS_LABELS[row.status] ?? row.status, fee: 'Aguardando confirmação dos negócios' } : null }
  const row = chartSignals.value.find(row => row.id === item.id); return row ? { title: row.decision === 'BUY' ? 'Sinal de compra' : 'Sinal de venda', time: row.candleTime, price: 0, quantity: 0, experimentId: row.experimentId, reason: row.reason, status: 'Sinal calculado em vela fechada', fee: 'Conforme execução da ordem' } : null
})
function inspect(kind: 'fill' | 'order' | 'signal', id: string) { inspected.value = { kind, id } }
const selectedPosition = computed(() => state.value?.positions.find(position => position.symbol === market.symbol.value && position.experimentId === selectedExperiment.value))
const averagePrice = computed(() => selectedPosition.value && Number(selectedPosition.value.quantity) > 0 ? Number(selectedPosition.value.costBasis) / Number(selectedPosition.value.quantity) : 0)
function changeSymbol(event: Event) { market.select((event.target as HTMLSelectElement).value) }
</script>
<template>
  <section class="panel market-panel">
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
      <div class="text-right">
        <div class="market-price">{{ ticker ? price(ticker.price) : '—' }} <small class="muted">USDT</small></div>
        <span v-if="ticker" class="text-sm" :class="ticker.changePct >= 0 ? 'positive' : 'negative'">
          {{ percent(ticker.changePct) }} <span class="muted">24h</span>
        </span>
        <span v-else class="muted text-sm">Carregando cotação</span>
      </div>
    </div>
    <div class="market-stats"><div><label>Máxima 24h</label>{{ ticker ? price(ticker.high) : '—' }}</div><div><label>Mínima 24h</label>{{ ticker ? price(ticker.low) : '—' }}</div><div><label>Volume 24h (USDT)</label>{{ ticker ? compact(ticker.quoteVolume) : '—' }}</div><div class="ml-auto"><label>Mercado / execução</label><span class="text-sm">Spot <span class="muted">/</span> <span class="text-lime-300">Demo</span></span></div></div>
    <div class="chart-toolbar"><div class="flex items-center gap-4"><div class="segment-control"><button v-for="timeframe in (['1h', '4h', '1d'] as Interval[])" :key="timeframe" :class="{ active: market.interval.value === timeframe }" :aria-pressed="market.interval.value === timeframe" @click="market.select(market.symbol.value, timeframe)">{{ timeframe === '1d' ? '1D' : timeframe }}</button></div><span class="h-4 w-px bg-slate-700" /><button class="indicator-toggle" :class="{ enabled: showEma }" :aria-pressed="showEma" @click="showEma = !showEma">EMA 9 / 21</button><button class="indicator-toggle" :class="{ enabled: showRsi }" :aria-pressed="showRsi" @click="showRsi = !showRsi">RSI 14</button></div><select v-model="selectedExperiment" aria-label="Filtrar operações por experimento" class="chart-experiment-select"><option value="">Todas as operações</option><option v-for="row in state?.experiments" :key="row.experiment.id" :value="row.experiment.id">{{ row.experiment.name }}</option></select></div>
    <div v-if="chartReady && market.error.value" class="small-info m-4" role="status">
      <UIcon name="i-lucide-wifi-off" /><span>{{ market.error.value }}</span>
      <button class="text-link" @click="market.history">Recarregar</button>
    </div>
    <ClientOnly v-if="chartReady">
      <MarketChart :fills="chartFills" :orders="chartOrders" :signals="chartSignals" :show-ema="showEma" :show-rsi="showRsi" :average-price="averagePrice" @inspect="inspect" />
      <template #fallback><div class="market-chart grid place-items-center muted text-sm">Preparando gráfico…</div></template>
    </ClientOnly>
    <div v-else class="market-chart grid place-items-center p-4 text-center" :aria-busy="market.loading.value">
      <p v-if="market.loading.value" role="status" class="muted flex gap-2 items-center text-sm">
        <UIcon name="i-lucide-loader-circle" class="animate-spin" />Carregando histórico de candles…
      </p>
      <div v-else class="grid justify-items-center gap-3">
        <p role="status" class="muted text-sm">{{ market.error.value }}</p>
        <button class="text-link" @click="market.history">Recarregar</button>
      </div>
    </div>
    <div class="chart-caption"><div class="chart-legend"><span class="positive">▲ Compra</span><span class="negative">▼ Venda</span><span class="warning">◇ Pendente</span><span v-if="showEma" style="color:#d7b66c"><i class="legend-line" />EMA 9</span><span v-if="showEma" style="color:#9689cf"><i class="legend-line" />EMA 21</span></div><span>Velas UTC · Horários de Cuiabá</span></div>
  </section>
  <Teleport to="body"><div v-if="detail" class="modal-backdrop" @click.self="inspected = null"><section class="modal-panel" role="dialog" aria-modal="true" :aria-label="detail.title"><div class="flex justify-between items-center"><h2>{{ detail.title }}</h2><button class="icon-button" aria-label="Fechar detalhes" @click="inspected = null"><UIcon name="i-lucide-x" /></button></div><p>{{ detail.reason }}</p><div class="mt-5"><div class="detail-row"><span>Experimento</span><span>{{ state?.experiments.find(row => row.experiment.id === detail?.experimentId)?.experiment.name }}</span></div><div class="detail-row"><span>Horário</span><span>{{ dateTime(detail.time) }}</span></div><div class="detail-row"><span>Preço confirmado</span><span>{{ detail.price ? price(detail.price) + ' USDT' : '—' }}</span></div><div class="detail-row"><span>Quantidade executada</span><span>{{ detail.quantity ? price(detail.quantity) : '—' }}</span></div><div class="detail-row"><span>Taxa</span><span>{{ detail.fee }}</span></div><p class="helper mt-4">{{ detail.status }}</p></div></section></div></Teleport>
</template>
<style scoped>
.market-ident, .market-pair { min-width: 0; }
.market-symbol-select { width: auto; max-width: 100%; border: 0; background: transparent; padding: 4px 22px 4px 0; font-size: 1rem; font-weight: 600; }
.market-symbol-select option { background: #151a24; }
.chart-experiment-select { width: auto; max-width: 240px; min-height: 44px; font-size: 0.875rem; padding: 10px 12px; background: #141b26; border-color: #293344; }
.indicator-toggle { min-height: 40px; font-size: 0.8125rem; color: #8999b0; padding: 8px 0; }
.indicator-toggle.enabled { color: #bdcaa5; }
@media(max-width:600px) {
  .chart-experiment-select { max-width: 100%; }
  .chart-caption .chart-legend { gap: 10px; }
}
</style>
