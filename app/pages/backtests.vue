<script setup lang="ts">
import type { BacktestDetail, BacktestSummary } from '#shared/types/api'
import { formatMoney, formatPercent } from '../utils/format'
import { scrollToSection } from '~/composables/choreography'
import { CHART } from '../utils/chart-theme'

const { state, canManage, api, refresh, error } = useLab()
const route = useRoute()
const toast = useToast()
const selectedVersion = ref('')
const strategyOptions = computed(() => state.value?.strategies.length
  ? state.value.strategies.map(row => ({ label: `${row.name} · ${row.definition.interval} · v${row.currentVersion}`, value: row.versionId }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const capital = ref(1000)
const feePercent = ref(.1)
const slippagePercent = ref(.05)
const isBusy = ref(false)
const dayMs = 86400000
const toDateInput = (time: number) => new Date(time).toISOString().slice(0, 10)
const backtestDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const lastDay = toDateInput(Date.now() - dayMs)
const startDate = ref(toDateInput(Math.max(Date.UTC(2026, 9, 3), Date.now() - 30 * dayMs)))
const endDate = ref(lastDay)
const maxEndDate = computed(() => startDate.value ? toDateInput(Math.min(Date.parse(lastDay), Date.parse(startDate.value) + 179 * dayMs)) : lastDay)
const selectedId = ref('')
const details = ref<Record<string, BacktestDetail>>({})
const comparedIds = ref<string[]>([])
const isLoadingDetails = reactive(new Set<string>())
const failedDetails = reactive(new Set<string>())
const resultPanel = useTemplateRef<HTMLElement>('resultPanel')
const backtestSummaries = computed(() => state.value?.backtests ?? [])
const selectedBacktest = computed(() => backtestSummaries.value.find(backtest => backtest.id === selectedId.value))
const result = computed(() => details.value[selectedId.value]?.result)
const coverage = computed(() => result.value?.coverage.filter(row => row.warning) ?? [])
const isRetrying = ref('')
const formatPercentValue = (value: number) => `${formatMoney(value)}%`
// Taxa e slippage ficam num grupo recolhível, com os valores no título: explícitos sem pesar no
// formulário. Se o envio esbarrar num campo inválido lá dentro, o grupo abre para mostrar.
const isCostsOpen = ref(false)
function revealInvalid(event: Event) {
  // Direto no DOM, na hora: o navegador tenta focar o campo logo depois deste evento, antes de o
  // Vue atualizar a tela. O @toggle do <details> sincroniza o estado.
  const group = (event.target as HTMLElement | null)?.closest<HTMLDetailsElement>('.backtest-costs')
  if (group) group.open = true
}

watchEffect(() => {
  if (selectedVersion.value || !state.value?.strategies.length) return
  selectedVersion.value = (state.value.strategies.find(row => row.id === route.query.strategy) ?? state.value.strategies[0])!.versionId
})

async function start() {
  isBusy.value = true
  try {
    const backtest = await api<{ id: string }>('backtests', {
      strategyVersionId: selectedVersion.value,
      options: {
        startTime: Date.parse(`${startDate.value}T00:00:00Z`),
        endTime: Date.parse(`${endDate.value}T23:59:59.999Z`),
        initialCapital: capital.value,
        feeRate: feePercent.value / 100,
        slippageRate: slippagePercent.value / 100,
      },
    })
    await refresh()
    await open(backtest.id)
    toast.add({ title: 'Backtest adicionado à fila', description: 'O processamento continua mesmo com esta página fechada.', color: 'success' })
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { isBusy.value = false }
}

async function loadDetail(id: string) {
  if (details.value[id]?.result || isLoadingDetails.has(id)) return
  isLoadingDetails.add(id)
  failedDetails.delete(id)
  try { details.value[id] = await api<BacktestDetail>(`backtests/${id}`) }
  catch { failedDetails.add(id) }
  finally { isLoadingDetails.delete(id) }
}

async function open(id: string) {
  selectedId.value = id
  if (selectedBacktest.value?.status === 'completed') void loadDetail(id)
  await nextTick()
  resultPanel.value?.focus({ preventScroll: true })
  scrollToSection(resultPanel.value)
}

watch(() => selectedBacktest.value?.status, status => {
  if (status === 'completed' && !failedDetails.has(selectedId.value)) void loadDetail(selectedId.value)
})

async function toggleComparison(id: string, event: Event) {
  const entry = event.target as HTMLInputElement
  if (!entry.checked) {
    comparedIds.value = comparedIds.value.filter(value => value !== id)
    return
  }
  if (comparedIds.value.length >= 3) {
    entry.checked = false
    toast.add({ title: 'Selecione até três testes para comparar', color: 'warning' })
    return
  }
  comparedIds.value.push(id)
  await loadDetail(id)
  if (!details.value[id]?.result) comparedIds.value = comparedIds.value.filter(value => value !== id)
}

const equityByTime = computed(() => {
  const backtest = details.value[selectedId.value]
  if (!backtest?.result) return []
  const result = backtest.result
  return [
    { id: backtest.id, name: backtest.definition.name, color: CHART.seriesColors[0], data: result.equityCurve.map(point => [point.time, (point.equity / result.initialCapital - 1) * 100] as [number, number]) },
    { id: 'benchmark', name: 'Comprar e manter', color: CHART.benchmark, dashed: true, data: result.equityCurve.map(point => [point.time, (point.benchmark / result.initialCapital - 1) * 100] as [number, number]) },
    ...comparedIds.value.filter(id => id !== selectedId.value).flatMap(id => {
      const compared = details.value[id]
      if (!compared?.result) return []
      const { equityCurve, initialCapital } = compared.result
      return [{ id, name: `${compared.definition.name} · ${backtestDate.format(compared.options.startTime)}`, data: equityCurve.map(point => [point.time, (point.equity / initialCapital - 1) * 100] as [number, number]) }]
    }),
  ]
})

async function retry(id: string) {
  isRetrying.value = id
  try {
    await api(`backtests/${id}/retry`, {})
    await refresh()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { isRetrying.value = '' }
}

const isProcessing = (backtest: BacktestSummary) => ['queued', 'running'].includes(backtest.status)
</script>

<template>
  <PageTitle title="Testes históricos" description="Compare estratégias usando a mesma carteira de 40 ativos, com custos e períodos explícitos.">
    <NuxtLink to="/metodologia#backtests" class="text-link">Metodologia dos testes <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
  </PageTitle>
  <div class="page-stack">
    <section v-if="canManage" class="panel">
      <div class="panel-header"><h2>Configurar backtest</h2></div>
      <form class="panel-body" @submit.prevent="start" @invalid.capture="revealInvalid">
        <div class="backtest-form">
          <div class="backtest-strategy">
            <label for="backtest-strategy">Estratégia e versão</label>
            <AppSelect id="backtest-strategy" v-model="selectedVersion" :options="strategyOptions" :is-disabled="!state?.strategies.length" required />
          </div>
          <div>
            <label for="backtest-start">Início (UTC)</label>
            <input id="backtest-start" v-model="startDate" type="date" min="2026-10-03" :max="endDate || lastDay" required />
          </div>
          <div>
            <label for="backtest-end">Fim (UTC)</label>
            <input id="backtest-end" v-model="endDate" type="date" :min="startDate" :max="maxEndDate" required />
          </div>
          <div class="form-group backtest-capital">
            <label for="backtest-capital">Capital inicial (USDT)</label>
            <input id="backtest-capital" v-model.number="capital" type="number" min="50" max="100000000" step="any" required aria-describedby="backtest-capital-help" />
            <small id="backtest-capital-help">Mínimo de 50 USDT, dividido igualmente entre os 40 ativos.</small>
          </div>
          <details class="backtest-costs" :open="isCostsOpen" @toggle="isCostsOpen = ($event.target as HTMLDetailsElement).open">
            <summary>
              <UIcon name="i-lucide-chevron-right" class="backtest-costs-arrow" aria-hidden="true" />
              <span>Custos simulados</span>
              <span class="backtest-costs-values">taxa {{ formatMoney(Number(feePercent) || 0) }}% · slippage {{ formatMoney(Number(slippagePercent) || 0) }}%</span>
            </summary>
            <div class="backtest-costs-fields">
              <div class="form-group">
                <label for="backtest-fee">Taxa por ordem (%)</label>
                <input id="backtest-fee" v-model.number="feePercent" type="number" min="0" max="5" step="0.01" required aria-describedby="backtest-costs-help" />
              </div>
              <div class="form-group">
                <label for="backtest-slippage">Slippage (%)</label>
                <input id="backtest-slippage" v-model.number="slippagePercent" type="number" min="0" max="5" step="0.01" required aria-describedby="backtest-costs-help" />
              </div>
              <p id="backtest-costs-help" class="meta-text">Entre 0 e 5% cada. Aplicados a todas as compras e vendas simuladas.</p>
            </div>
          </details>
        </div>
        <div class="section-actions">
          <NuxtLink v-if="!state?.strategies.length" to="/estrategias" class="text-link mr-auto">Criar uma estratégia <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          <p v-else class="help">Escolha até 180 dias completos. As ordens são simuladas na abertura da vela seguinte ao sinal.</p>
          <UButton type="submit" icon="i-lucide-play" :loading="isBusy" :disabled="!selectedVersion">Executar backtest</UButton>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Testes registrados</h2>
          <p>Marque até três testes concluídos para adicionar suas curvas ao resultado aberto.</p>
        </div>
        <span v-if="comparedIds.length" class="tag">{{ comparedIds.length }} {{ comparedIds.length === 1 ? 'selecionado' : 'selecionados' }}</span>
      </div>
      <div v-if="!state && error" class="loading-line" role="status">Testes indisponíveis.</div>
      <LoadingSkeleton v-else-if="!state" :quantity="3" label="Carregando testes…" />
      <div v-else-if="!backtestSummaries.length" class="empty-state">
        <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-flask-conical" /></span>
        <h3>Nenhum teste histórico</h3>
        <p>{{ canManage ? 'Escolha uma estratégia e um período para executar o primeiro teste.' : 'Os resultados aparecerão aqui quando o laboratório registrar seus primeiros testes.' }}</p>
      </div>
      <div v-else class="table-wrapper">
        <table class="data-table responsive-table backtest-table" role="table" aria-label="Testes registrados">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Estratégia</th>
              <th scope="col" role="columnheader">Período</th>
              <th scope="col" role="columnheader">Status</th>
              <th scope="col" role="columnheader" class="align-right">Retorno líquido</th>
              <th scope="col" role="columnheader" class="align-right">Drawdown máximo</th>
              <th scope="col" role="columnheader">Comparar</th>
              <th scope="col" role="columnheader"><span class="sr-only">Ações do teste</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr v-for="backtest in backtestSummaries" :key="backtest.id" :class="{ 'selected-backtest': selectedId === backtest.id }" role="row">
              <td role="cell" class="table-identity">
                <strong>{{ backtest.definition.name }}</strong>
                <span class="meta-text block mt-1">{{ backtest.definition.interval }} · {{ formatMoney(backtest.options.initialCapital) }} USDT</span>
              </td>
              <td role="cell" class="muted" data-label="Período">
                <span class="whitespace-nowrap">{{ backtestDate.format(backtest.options.startTime) }}</span> a <span class="whitespace-nowrap">{{ backtestDate.format(backtest.options.endTime) }}</span>
              </td>
              <td role="cell">
                <StatusBadge :status="backtest.status" />
                <span v-if="isProcessing(backtest)" class="backtest-progress-wrapper">
                  <progress class="backtest-progress" :value="backtest.progress" max="100" :aria-label="`Progresso de ${backtest.definition.name}`" />
                  <span v-if="backtest.status === 'running'" class="backtest-progress-value" aria-hidden="true">{{ Math.round(backtest.progress) }}%</span>
                </span>
                <span v-if="backtest.error" class="block text-xs negative mt-1 max-w-48">{{ backtest.error }}</span>
              </td>
              <td role="cell" class="align-right main-cell" data-label="Retorno líquido" :class="{ positive: (backtest.metrics?.returnPercent ?? 0) > 0, negative: (backtest.metrics?.returnPercent ?? 0) < 0 }">
                {{ formatPercent(backtest.metrics?.returnPercent) }}
                <span class="mobile-only meta-text">retorno líquido</span>
              </td>
              <td role="cell" class="align-right muted" data-label="Drawdown">{{ backtest.metrics ? `${formatMoney(backtest.metrics.maxDrawdownPercent)}%` : '—' }}</td>
              <td role="cell" class="comparison-cell">
                <label class="compare-toggle">
                  <input type="checkbox" :aria-label="`Comparar ${backtest.definition.name}`" :disabled="backtest.status !== 'completed' || isLoadingDetails.has(backtest.id)" :checked="comparedIds.includes(backtest.id)" @change="toggleComparison(backtest.id, $event)" />
                  <span>Comparar</span>
                </label>
              </td>
              <td role="cell" class="table-action align-right">
                <button v-if="backtest.status === 'failed' && canManage" type="button" class="text-link" :disabled="Boolean(isRetrying)" @click="retry(backtest.id)">{{ isRetrying === backtest.id ? 'Reenviando…' : 'Tentar novamente' }}</button>
                <button
                  v-else
                  type="button"
                  class="text-link"
                  :aria-current="selectedId === backtest.id ? 'true' : undefined"
                  @click="open(backtest.id)">{{ backtest.status === 'completed' ? 'Ver resultado' : 'Ver status' }} <span class="sr-only">de {{ backtest.definition.name }}</span><UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="selectedBacktest" ref="resultPanel" tabindex="-1" class="result-panel page-stack" aria-label="Resultado selecionado">
      <div v-if="!result" class="panel">
        <div class="panel-header"><h2>{{ selectedBacktest.definition.name }}</h2><StatusBadge :status="selectedBacktest.status" /></div>
        <div class="panel-body">
          <p v-if="failedDetails.has(selectedId)" class="help" role="alert">Não foi possível carregar o resultado.</p>
          <p v-else class="help" role="status">{{ selectedBacktest.error ?? (selectedBacktest.status === 'completed' ? 'Carregando resultado…' : 'O resultado estará disponível quando o processamento terminar.') }}</p>
          <button v-if="failedDetails.has(selectedId)" type="button" class="text-link" @click="loadDetail(selectedId)">Carregar novamente</button>
        </div>
      </div>
      <template v-else>
        <div class="result-header">
          <div>
            <h2>{{ selectedBacktest.definition.name }}</h2>
            <p class="help">{{ backtestDate.format(selectedBacktest.options.startTime) }} a {{ backtestDate.format(selectedBacktest.options.endTime) }} (UTC) · Velas de {{ selectedBacktest.definition.interval }} · Custos incluídos</p>
          </div>
          <div class="result-exports">
            <UButton :to="`/api/lab/backtests/${selectedId}/export?format=csv`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Operações CSV</UButton>
            <UButton :to="`/api/lab/backtests/${selectedId}/export`" external color="neutral" variant="outline" size="sm" icon="i-lucide-braces">Resultado JSON</UButton>
          </div>
        </div>
        <dl class="metrics-grid" data-tilt aria-label="Métricas do resultado">
          <div class="metric-card"><dt class="metric-top">Retorno líquido</dt><dd class="metric-value" :class="{ positive: result.returnPercent > 0, negative: result.returnPercent < 0 }"><AnimatedCounter :key="selectedId" :value="result.returnPercent" :formatter="formatPercent" /></dd><dd class="metric-footer">{{ formatMoney(result.netPnl) }} USDT</dd></div>
          <div class="metric-card"><dt class="metric-top">Drawdown máximo</dt><dd class="metric-value"><AnimatedCounter :key="selectedId" :value="result.maxDrawdownPercent" :formatter="formatPercentValue" /></dd><dd class="metric-footer">Maior queda a partir de um pico</dd></div>
          <div class="metric-card"><dt class="metric-top">Taxa de acerto</dt><dd class="metric-value"><template v-if="result.winRate === null">—</template><AnimatedCounter v-else :key="selectedId" :value="result.winRate" :formatter="formatPercentValue" /></dd><dd class="metric-footer">{{ result.closedTradeCount }} operações encerradas</dd></div>
          <div class="metric-card"><dt class="metric-top">Comprar e manter</dt><dd class="metric-value" :class="{ positive: result.benchmarkReturnPercent > 0, negative: result.benchmarkReturnPercent < 0 }"><AnimatedCounter :key="selectedId" :value="result.benchmarkReturnPercent" :formatter="formatPercent" /></dd><dd class="metric-footer">Mesma carteira e capital inicial</dd></div>
        </dl>
        <section class="panel">
          <div class="panel-header"><div><h2>Retorno acumulado</h2><p>Variação percentual sobre o capital inicial de cada teste.</p></div></div>
          <div class="panel-body">
            <ClientOnly>
              <LineChart :series="equityByTime" is-percent :height="316" />
              <template #fallback><div class="loading-line" role="status">Preparando gráfico…</div></template>
            </ClientOnly>
          </div>
        </section>
        <section class="panel">
          <div class="panel-header">
            <h2>Registro e reprodução</h2>
            <UButton :to="`/api/lab/backtests/${selectedId}/data`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Exportar dados de entrada</UButton>
          </div>
          <div class="panel-body reproducibility">
            <dl class="detail-list">
              <div class="detail-row"><dt>Taxas simuladas</dt><dd>{{ formatMoney(result.totalFees) }} USDT</dd></div>
              <div class="detail-row"><dt>Fator de lucro</dt><dd>{{ result.profitFactor === null ? 'Não definido' : formatMoney(result.profitFactor) }}</dd></div>
              <div class="detail-row"><dt>Versão do motor</dt><dd>{{ result.engineVersion }}</dd></div>
              <div class="detail-row"><dt>Ativos com observação de cobertura</dt><dd>{{ coverage.length }}</dd></div>
            </dl>
            <ul v-if="coverage.length" class="compact-info coverage-list">
              <li v-for="row in coverage" :key="row.symbol"><strong>{{ row.symbol }}</strong> · {{ row.warning }}</li>
            </ul>
            <div><p class="field-label">SHA-256 dos dados</p><pre class="code-block">{{ result.dataHash }}</pre></div>
            <p class="help">As posições ainda abertas são avaliadas pelo último fechamento disponível. O patrimônio também inclui o saldo em caixa.</p>
          </div>
        </section>
      </template>
    </section>
  </div>
</template>

<style scoped>
.backtest-form { display: grid; grid-template-columns: minmax(0, 1.45fr) repeat(2, minmax(0, 1fr)); gap: .9rem 1rem; }
.selected-backtest { background: color-mix(in srgb, var(--accent) 8%, var(--panel)); }
.backtest-progress-wrapper { display: flex; align-items: center; gap: .5rem; margin-top: .55rem; }
.backtest-progress { display: block; width: 6rem; max-width: 100%; height: .35rem; accent-color: var(--accent); }
.backtest-progress-value { color: var(--muted); font-family: var(--font-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
/* Custos simulados: ao lado do capital, com o título alinhado ao campo (desce a altura do rótulo). */
.backtest-costs { grid-column: 2 / -1; align-self: start; margin-top: calc(.8125rem * 1.55 + .45rem); border: 1px solid var(--soft-line); border-radius: var(--control-radius); background: rgb(255 255 255 / .012); }
.backtest-costs summary { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .6rem; min-height: 2.75rem; padding: .5rem .8rem; color: var(--muted); font-size: .8125rem; font-weight: 520; cursor: pointer; list-style: none; border-radius: inherit; }
.backtest-costs summary::-webkit-details-marker { display: none; }
.backtest-costs summary:hover { color: var(--text); }
.backtest-costs-arrow { flex: none; color: var(--dimmed); transition: transform .16s ease-out; }
.backtest-costs[open] .backtest-costs-arrow { transform: rotate(90deg); }
.backtest-costs-values { margin-inline-start: auto; color: var(--dimmed); font-family: var(--font-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
.backtest-costs-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem 1rem; padding: .25rem .8rem .9rem; }
.backtest-costs-fields > p { grid-column: 1 / -1; }
.backtest-costs:has(:user-invalid) { border-color: rgb(255 154 166 / .4); }
.backtest-costs:has(:user-invalid) .backtest-costs-fields > p { color: var(--red); }
.comparison-cell { text-align: center; }
.compare-toggle { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.75rem; margin: 0; }
.compare-toggle span { display: none; }
.result-header, .result-exports { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.result-header { justify-content: space-between; }
.result-header h2 { font-size: 1.5rem; margin-bottom: .35rem; }
.result-panel { padding-top: .45rem; }
.reproducibility { display: grid; gap: 1rem; }
.coverage-list { display: grid; gap: .35rem; }
@container (min-width: 42rem) and (max-width: 49rem) {
  .backtest-table { --table-gap: .45rem; }
  .backtest-table td { font-size: .8125rem; }
}
@container (max-width: 42rem) {
  .compare-toggle span { display: inline; }
  /* Comparar e abrir o resultado ficam juntos, numa linha própria. */
  .backtest-table tbody tr::after { order: 4; flex-basis: 100%; height: 0; content: ''; }
  .backtest-table td.comparison-cell, .backtest-table td.table-action { order: 5; }
  .backtest-table .compare-toggle { min-height: 2.25rem; }
  .backtest-table .backtest-progress-wrapper { display: inline-flex; vertical-align: middle; margin: 0 0 0 .5rem; }
}
@media (pointer: coarse) {
  .backtest-table .compare-toggle { min-height: 2.75rem; }
}
@media (max-width: 42rem) {
  .backtest-form { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .backtest-strategy, .backtest-capital, .backtest-costs { grid-column: 1 / -1; }
  .backtest-costs { margin-top: 0; }
}
</style>
