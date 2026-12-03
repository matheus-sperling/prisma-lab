<script setup lang="ts">
import { PORTFOLIO, PORTFOLIO_SOURCE } from '#shared/data/portfolio'
import { formatCompact, formatPercent, formatPrice } from '../utils/format'

const market = useMarket()
const search = ref('')
const category = ref('')
const sortOrder = ref('rank')
const sourceUrl = `https://docs.google.com/spreadsheets/d/${PORTFOLIO_SOURCE.spreadsheetId}/edit#gid=170850356`
const portfolioVersion = PORTFOLIO_SOURCE.version
const portfolioSize = PORTFOLIO.length
const categories = [...new Set(PORTFOLIO.map(coin => coin.category))].sort()
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
const filtered = computed(() => {
  const searchTerm = normalize(search.value)
  return PORTFOLIO
    .filter(coin => normalize(`${coin.name} ${coin.asset} ${coin.symbol}`).includes(searchTerm) && (!category.value || coin.category === category.value))
    .map(coin => ({ ...coin, ticker: market.tickers.value[coin.symbol] }))
    .sort((a, b) => {
      if (sortOrder.value === 'change') return ((b.ticker?.changePercent ?? -Infinity) - (a.ticker?.changePercent ?? -Infinity)) || a.rank - b.rank
      if (sortOrder.value === 'volume') return ((b.ticker?.quoteVolume ?? -Infinity) - (a.ticker?.quoteVolume ?? -Infinity)) || a.rank - b.rank
      return a.rank - b.rank
    })
})

const maxVolume = computed(() => Math.max(1, ...filtered.value.map(coin => coin.ticker?.quoteVolume ?? 0)))

function reset() {
  search.value = ''
  category.value = ''
  sortOrder.value = 'rank'
}
async function openMarket(symbol: string) {
  market.select(symbol)
  await navigateTo('/mercado')
}
</script>

<template>
  <PageTitle title="Carteira de pesquisa" description="Quarenta criptomoedas selecionadas por volume negociado e frequência no ranking da Binance.">
    <UButton
      :to="sourceUrl"
      target="_blank"
      rel="noopener noreferrer"
      color="neutral"
      variant="outline"
      trailing-icon="i-lucide-external-link">Planilha de origem</UButton>
  </PageTitle>
  <div class="page-stack">
    <div class="portfolio-source" data-surface>
      <UIcon name="i-lucide-calendar-range" aria-hidden="true" />
      <p><strong>Seleção de 26/09 a 02/10/2026</strong><br>Composição fixa, incluindo stablecoins. As cotações acompanham o mercado da Binance Spot.</p>
      <span class="meta-text">Versão {{ portfolioVersion }}</span>
    </div>
    <section class="panel">
      <div class="panel-header">
        <h2>Ativos da seleção</h2>
        <span class="meta-text" role="status">{{ filtered.length }} de {{ portfolioSize }} ativos</span>
      </div>
      <div class="portfolio-filters">
        <div class="form-group">
          <label for="coin-search">Buscar ativo</label>
          <div class="portfolio-search">
            <UIcon name="i-lucide-search" aria-hidden="true" />
            <input id="coin-search" v-model="search" type="search" placeholder="Nome ou símbolo" autocomplete="off" />
          </div>
        </div>
        <div class="form-group">
          <label for="coin-category">Categoria</label>
          <AppSelect id="coin-category" v-model="category" :options="[{ label: 'Todas', value: '' }, ...categories.map(item => ({ label: item, value: item }))]" />
        </div>
        <div class="form-group">
          <label for="coin-sort">Ordenar por</label>
          <AppSelect id="coin-sort" v-model="sortOrder" :options="[{ label: 'Ranking original', value: 'rank' }, { label: 'Variação 24h', value: 'change' }, { label: 'Volume atual', value: 'volume' }]" />
        </div>
      </div>
      <div v-if="filtered.length" class="table-wrapper">
        <table class="data-table responsive-table portfolio-table" role="table" aria-label="Carteira de pesquisa" data-rows="simple">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Ranking</th>
              <th scope="col" role="columnheader">Criptomoeda</th>
              <th scope="col" role="columnheader">Categoria</th>
              <th scope="col" role="columnheader" class="align-right">Preço (USDT)</th>
              <th scope="col" role="columnheader" class="align-right">Variação 24h</th>
              <th scope="col" role="columnheader" class="align-right">Volume 24h (USDT)</th>
              <th scope="col" role="columnheader" class="align-right">Aparições</th>
              <th scope="col" role="columnheader"><span class="sr-only">Gráfico</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr v-for="coin in filtered" :key="coin.symbol" role="row">
              <td role="cell" class="desktop-cell" data-label="Ranking"><span class="rank" :class="{ accent: coin.rank <= 3 }">{{ String(coin.rank).padStart(2, '0') }}</span></td>
              <td role="cell" class="table-identity">
                <div class="table-coin">
                  <CoinAvatar :asset="coin.asset" small />
                  <div class="table-name">
                    <strong>{{ coin.name }}</strong>
                    <small class="desktop-cell">{{ coin.asset }} / USDT</small>
                    <small class="mobile-only"><span class="inline-rank" :class="{ accent: coin.rank <= 3 }">{{ String(coin.rank).padStart(2, '0') }}</span> {{ coin.asset }} · {{ coin.category }}</small>
                  </div>
                </div>
              </td>
              <td role="cell" class="desktop-cell" data-label="Categoria" :title="coin.description"><span class="tag">{{ coin.category }}</span></td>
              <td role="cell" class="align-right main-cell" data-label="Preço (USDT)">
                {{ coin.ticker ? formatPrice(coin.ticker.price) : '—' }}
                <span v-if="coin.ticker" class="card-sheet mobile-only" :class="{ positive: coin.ticker.changePercent > 0, negative: coin.ticker.changePercent < 0 }">{{ formatPercent(coin.ticker.changePercent) }}</span>
              </td>
              <td role="cell" class="align-right desktop-cell" data-label="Variação 24h">
                <span v-if="coin.ticker" class="card-sheet" :class="{ positive: coin.ticker.changePercent > 0, negative: coin.ticker.changePercent < 0 }">{{ formatPercent(coin.ticker.changePercent) }}</span>
                <span v-else class="muted">—</span>
              </td>
              <td role="cell" class="align-right desktop-cell" data-label="Volume 24h (USDT)">
                <span class="volume-cell">
                  {{ coin.ticker ? formatCompact(coin.ticker.quoteVolume) : '—' }}
                  <span class="volume-bar" aria-hidden="true"><i :style="{ width: `${coin.ticker ? Math.max(3, coin.ticker.quoteVolume / maxVolume * 100) : 0}%` }" /></span>
                </span>
              </td>
              <td role="cell" class="align-right muted desktop-cell" data-label="Aparições">{{ coin.appearanceCount }} / 7 dias</td>
              <td role="cell" class="table-action align-right">
                <button type="button" class="icon-button portfolio-open" data-press="overlay" :aria-label="`Abrir gráfico de ${coin.asset}`" @click="openMarket(coin.symbol)">
                  <UIcon name="i-lucide-chart-candlestick" aria-hidden="true" /><span>Gráfico</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state">
        <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-search-x" /></span>
        <h3>Nenhum ativo encontrado</h3>
        <p>Use outro termo ou selecione uma categoria diferente.</p>
        <button type="button" class="text-link" @click="reset">Limpar filtros</button>
      </div>
      <div class="table-footer">
        <span>Ranking da pesquisa · Volume acumulado × aparições ÷ 7</span>
        <NuxtLink to="/metodologia#universo" class="text-link">Como a carteira foi selecionada <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.portfolio-source { display: flex; flex-wrap: wrap; align-items: start; gap: .55rem .85rem; padding: .95rem var(--panel-gap); color: var(--muted); font-size: .875rem; }
.portfolio-source > .iconify { flex: none; margin-top: .18rem; color: var(--accent); font-size: 1.1rem; }
.portfolio-source p { flex: 1 1 22rem; }
.portfolio-source strong { color: var(--text); font-weight: 610; }
.portfolio-source .meta-text { padding-top: .12rem; }
.portfolio-filters { display: grid; grid-template-columns: minmax(12rem, 1.4fr) repeat(2, minmax(0, 1fr)); gap: .85rem; padding: .9rem var(--panel-gap) 1rem; border-bottom: 1px solid var(--line); }
.portfolio-search { position: relative; }
.portfolio-search .iconify { position: absolute; inset-inline-start: .75rem; top: 50%; transform: translateY(-50%); color: var(--dimmed); pointer-events: none; }
.portfolio-search input { padding-inline-start: 2.2rem; }
.portfolio-open span:not(.iconify) { display: none; }
.rank { display: inline-grid; place-items: center; min-width: 2rem; height: 1.5rem; padding-inline: .35rem; border: 1px solid var(--line); border-radius: .375rem; color: var(--muted); font-family: var(--font-mono); font-size: .75rem; }
.rank.accent { border-color: var(--accent-line); color: var(--accent); background: var(--accent-surface); }
.volume-cell { display: inline-grid; justify-items: end; gap: .3rem; }
.volume-bar { display: block; width: 5rem; height: 3px; border-radius: 3px; background: rgb(255 255 255 / .06); }
.volume-bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, rgb(var(--accent-rgb) / .35), var(--accent)); }
.portfolio-table tbody tr { cursor: default; }
@container (min-width: 42rem) and (max-width: 49rem) {
  .portfolio-table { --table-gap: .45rem; }
  .portfolio-table td { font-size: .8125rem; }
}
.inline-rank { color: var(--dimmed); font-family: var(--font-mono); font-size: .6875rem; }
.inline-rank.accent { color: var(--accent); }
@container (max-width: 42rem) {
  /* A linha inteira abre o gráfico: o botão cobre a linha, sem aparecer. */
  .portfolio-table tbody tr { position: relative; min-height: 4rem; }
  .portfolio-table td.table-action { display: contents; }
  .portfolio-open { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; border-radius: 0; }
  .portfolio-open > * { display: none; }
  .portfolio-open:hover:not(:disabled) { background: var(--highlight); }
  .portfolio-open:focus-visible { outline-offset: -2px; }
  .portfolio-table td.main-cell .card-sheet { margin-top: .2rem; }
}
@media (max-width: 42rem) {
  .portfolio-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .portfolio-filters > :first-child { grid-column: 1 / -1; }
  .portfolio-source .meta-text { padding-inline-start: 1.85rem; }
}
@media (max-width: 22rem) {
  .portfolio-filters { grid-template-columns: minmax(0, 1fr); }
}
</style>
