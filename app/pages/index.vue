<script setup lang="ts">
import { PORTFOLIO } from '#shared/data/portfolio'
import { formatCompact, formatDateTime, formatMoney, formatPercent, formatPrice } from '../utils/format'

const { state, canManage, error } = useLab()
const market = useMarket()
const openExperiments = computed(() => state.value?.experiments.filter(row => row.experiment.status !== 'closed') ?? [])
const balances = computed(() => state.value?.positions.filter(position => openExperiments.value.some(row => row.experiment.id === position.experimentId)) ?? [])
const equity = computed(() => balances.value.reduce((sum, p) => sum + Number(p.cash) + Number(p.quantity) * (market.tickers.value[p.symbol]?.price ?? Number(p.markPrice)), 0))
const budget = computed(() => openExperiments.value.reduce((sum, row) => sum + Number(row.experiment.budget), 0))
const result = computed(() => equity.value - budget.value)
const openPositions = computed(() => balances.value.filter(p => Number(p.quantity) > 0).length)
const completedBacktests = computed(() => state.value?.backtests.filter(backtest => backtest.status === 'completed') ?? [])
const experimentName = (id: string) => state.value?.experiments.find(row => row.experiment.id === id)?.experiment.name ?? 'Experimento'
const watchlist = computed(() => PORTFOLIO.slice(0, 6).map(coin => ({ ...coin, ticker: market.tickers.value[coin.symbol] })))
const maxVolume = computed(() => Math.max(1, ...watchlist.value.map(coin => coin.ticker?.quoteVolume ?? 0)))
const formatSignedMoney = (value: number) => `${value > 0 ? '+' : ''}${formatMoney(value)}`
async function openMarket(symbol: string) {
  market.select(symbol)
  await navigateTo('/mercado')
}
</script>

<template>
  <PageTitle title="Visão geral" description="Acompanhe o capital em teste, as cotações e as últimas operações do laboratório.">
    <UButton v-if="canManage" :to="{ path: '/operacoes', query: { novo: '1' } }" icon="i-lucide-plus">Novo experimento demo</UButton>
  </PageTitle>
  <div class="page-stack">
    <dl class="metrics-grid" data-tilt aria-label="Resumo do laboratório">
      <div class="metric-card">
        <dt class="metric-top"><UIcon name="i-lucide-wallet" aria-hidden="true" /> Patrimônio em teste</dt>
        <dd class="metric-value"><AnimatedCounter v-if="state" :value="equity" :formatter="formatMoney" /><template v-else>—</template><small>USDT</small></dd>
        <dd class="metric-footer">{{ state ? `${openExperiments.length} ${openExperiments.length === 1 ? 'experimento aberto' : 'experimentos abertos'}` : 'Capital dos experimentos demo' }}</dd>
      </div>
      <div class="metric-card">
        <dt class="metric-top"><UIcon name="i-lucide-trending-up" aria-hidden="true" /> Resultado demo</dt>
        <dd class="metric-value" :class="{ positive: state && result > 0, negative: state && result < 0 }">
          <AnimatedCounter v-if="state" :value="result" :formatter="formatSignedMoney" /><template v-else>—</template><small>USDT</small>
        </dd>
        <dd class="metric-footer">
          <template v-if="budget">
            <span class="card-sheet" :class="{ positive: result > 0, negative: result < 0 }">{{ formatPercent(result / budget * 100) }}</span> sobre o capital inicial
          </template>
          <template v-else>Patrimônio menos capital inicial</template>
        </dd>
      </div>
      <div class="metric-card">
        <dt class="metric-top"><UIcon name="i-lucide-chart-no-axes-combined" aria-hidden="true" /> Posições abertas</dt>
        <dd class="metric-value"><AnimatedCounter v-if="state" :value="openPositions" /><template v-else>—</template></dd>
        <dd class="metric-footer">Carteira de 40 pares Spot / USDT</dd>
      </div>
      <div class="metric-card">
        <dt class="metric-top"><UIcon name="i-lucide-flask-conical" aria-hidden="true" /> Testes concluídos</dt>
        <dd class="metric-value"><AnimatedCounter v-if="state" :value="completedBacktests.length" /><template v-else>—</template></dd>
        <dd class="metric-footer">{{ state?.backtests.some(backtest => backtest.status === 'running') ? 'Há um teste em processamento' : 'Testes históricos finalizados' }}</dd>
      </div>
    </dl>
    <div class="chart-layout">
      <MarketPanel />
      <OrderPanel class="overview-order" />
    </div>
    <section class="panel">
      <div class="panel-header">
        <h2>Últimas ordens demo</h2>
        <NuxtLink to="/operacoes#historico" class="text-link">Ver histórico <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
      </div>
      <OrderTable :limit="5" />
    </section>
    <div class="bottom-grid">
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Carteira de pesquisa</h2>
            <p>Primeiros ativos da seleção por liquidez e frequência.</p>
          </div>
          <NuxtLink to="/carteira" class="text-link">Ver os 40 ativos <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
        </div>
        <div class="table-wrapper">
          <table class="data-table responsive-table" role="table" aria-label="Resumo da carteira de pesquisa" data-rows="simple">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Ativo</th>
                <th scope="col" role="columnheader" class="align-right">Preço (USDT)</th>
                <th scope="col" role="columnheader" class="align-right">Variação 24h</th>
                <th scope="col" role="columnheader" class="align-right">Volume 24h</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="coin in watchlist" :key="coin.symbol" role="row">
                <td role="cell" class="table-identity">
                  <button type="button" class="table-coin active-button" @click="openMarket(coin.symbol)">
                    <CoinAvatar :asset="coin.asset" small />
                    <span class="table-name"><strong>{{ coin.name }}</strong><small>{{ coin.asset }} / USDT</small></span>
                    <span class="sr-only">Abrir gráfico</span>
                  </button>
                </td>
                <td role="cell" class="align-right main-cell" data-label="Preço (USDT)">
                  {{ coin.ticker ? formatPrice(coin.ticker.price) : '—' }}
                  <span class="mobile-only" :class="{ positive: coin.ticker && coin.ticker.changePercent > 0, negative: coin.ticker && coin.ticker.changePercent < 0 }">{{ formatPercent(coin.ticker?.changePercent) }}</span>
                </td>
                <td role="cell" class="align-right desktop-cell" :class="{ positive: coin.ticker && coin.ticker.changePercent > 0, negative: coin.ticker && coin.ticker.changePercent < 0 }" data-label="Variação 24h">{{ formatPercent(coin.ticker?.changePercent) }}</td>
                <td role="cell" class="align-right muted desktop-cell" data-label="Volume 24h">
                  <span class="volume-cell">
                    {{ coin.ticker ? formatCompact(coin.ticker.quoteVolume) : '—' }}
                    <span class="volume-bar" aria-hidden="true"><i :style="{ width: `${coin.ticker ? Math.max(4, coin.ticker.quoteVolume / maxVolume * 100) : 0}%` }" /></span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="table-footer"><span>Fonte das cotações · Binance Spot</span></div>
      </section>
      <section class="panel">
        <div class="panel-header">
          <div><h2>Sinais recentes</h2><p>Decisões calculadas no fechamento das velas.</p></div>
        </div>
        <div v-if="!state && error" class="loading-line" role="status">Sinais indisponíveis.</div>
        <LoadingSkeleton v-else-if="!state" variant="list" :quantity="4" label="Carregando sinais…" />
        <ul v-else-if="state.signals.length" class="activity-list">
          <li v-for="signal in state.signals.slice(0, 6)" :key="signal.id" class="activity-item">
            <StatusBadge :status="signal.decision" />
            <div>
              <strong>{{ signal.symbol.replace('USDT', ' / USDT') }}</strong>
              <p class="help">{{ signal.reason }}</p>
              <div class="meta-text mt-1">{{ experimentName(signal.experimentId) }} · {{ formatDateTime(signal.createdAt) }}</div>
            </div>
          </li>
        </ul>
        <div v-else class="empty-state">
          <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-radio" /></span>
          <h3>Nenhum sinal registrado</h3>
          <p>Os sinais e seus motivos aparecem quando um experimento começa a avaliar as regras da estratégia.</p>
          <NuxtLink to="/estrategias" class="text-link">Explorar estratégias <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
        </div>
        <div v-if="state" class="table-footer">
          <span>{{ state?.settings.isTradingEnabled ? 'Envio demo habilitado' : 'Envio demo suspenso' }}</span>
          <span>{{ state?.settings.lastWorkerAt ? formatDateTime(state.settings.lastWorkerAt) : 'Sem processamento recente' }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.active-button { min-height: 2.75rem; }
/* No celular o boleto fica só no Mercado, para a visão geral não virar um rolo. */
@media (max-width: 48rem) { .overview-order { display: none; } }
.active-button:hover strong { color: var(--accent); }
/* Sinais como linha do tempo: um trilho vertical ligando os eventos. */
.activity-list { position: relative; padding: .5rem var(--panel-gap); }
.activity-list::before { position: absolute; inset: 1.4rem auto 1.4rem calc(var(--panel-gap) + 2.1rem); width: 1px; content: ''; background: linear-gradient(var(--line), var(--soft-line)); }
.activity-item { position: relative; display: flex; align-items: start; gap: .75rem; padding: .8rem 0; overflow-wrap: anywhere; }
.activity-item .status-badge { flex: none; min-width: 4.25rem; justify-content: center; margin-top: .05rem; background: var(--panel); }
.activity-item strong { font-size: .875rem; font-weight: 560; }
.volume-cell { display: inline-grid; justify-items: end; gap: .3rem; }
.volume-bar { display: block; width: 4.5rem; height: 3px; border-radius: 3px; background: rgb(255 255 255 / .06); }
.volume-bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, rgb(var(--accent-rgb) / .35), var(--accent)); }
</style>
