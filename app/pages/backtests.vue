<script setup lang="ts">
import type { BacktestDetail, BacktestSummary } from '#shared/types/api'
import { money, percent } from '../utils/format'
import { scrollToSection } from '~/composables/useChoreography'
import { CHART } from '../utils/chart-theme'

const { state, isAdmin, api, refresh, error } = useLab()
const route = useRoute()
const toast = useToast()
const selectedVersion = ref('')
const strategyOptions = computed(() => state.value?.strategies.length
  ? state.value.strategies.map(row => ({ label: `${row.name} · ${row.definition.interval} · v${row.currentVersion}`, value: row.versionId }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const capital = ref(1000)
const fee = ref(.1)
const slippage = ref(.05)
const busy = ref(false)
const dayMs = 86400000
const day = (time: number) => new Date(time).toISOString().slice(0, 10)
const testDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const lastDay = day(Date.now() - dayMs)
const startDate = ref(day(Math.max(Date.UTC(2026, 9, 3), Date.now() - 30 * dayMs)))
const endDate = ref(lastDay)
const latestEnd = computed(() => startDate.value ? day(Math.min(Date.parse(lastDay), Date.parse(startDate.value) + 179 * dayMs)) : lastDay)
const selectedId = ref('')
const details = ref<Record<string, BacktestDetail>>({})
const compareIds = ref<string[]>([])
const loadingDetails = reactive(new Set<string>())
const failedDetails = reactive(new Set<string>())
const resultPanel = useTemplateRef<HTMLElement>('resultPanel')
const jobs = computed(() => state.value?.backtests ?? [])
const selectedJob = computed(() => jobs.value.find(job => job.id === selectedId.value))
const result = computed(() => details.value[selectedId.value]?.result)
const coverage = computed(() => result.value?.coverage.filter(row => row.warning) ?? [])
const retrying = ref('')
const rate = (value: number) => `${money(value)}%`
// Taxa e slippage ficam num grupo recolhível, com os valores no título: explícitos sem pesar no
// formulário. Se o envio esbarrar num campo inválido lá dentro, o grupo abre para mostrar.
const costsOpen = ref(false)
function revealInvalid(event: Event) {
  // Direto no DOM, na hora: o navegador tenta focar o campo logo depois deste evento, antes de o
  // Vue atualizar a tela. O @toggle do <details> sincroniza o estado.
  const group = (event.target as HTMLElement | null)?.closest<HTMLDetailsElement>('.bt-costs')
  if (group) group.open = true
}

watchEffect(() => {
  if (selectedVersion.value || !state.value?.strategies.length) return
  selectedVersion.value = (state.value.strategies.find(row => row.id === route.query.strategy) ?? state.value.strategies[0])!.versionId
})

async function start() {
  busy.value = true
  try {
    const job = await api<{ id: string }>('backtests', {
      strategyVersionId: selectedVersion.value,
      options: {
        start: Date.parse(`${startDate.value}T00:00:00Z`),
        end: Date.parse(`${endDate.value}T23:59:59.999Z`),
        initialCapital: capital.value,
        feeRate: fee.value / 100,
        slippageRate: slippage.value / 100,
      },
    })
    await refresh()
    await open(job.id)
    toast.add({ title: 'Backtest adicionado à fila', description: 'O processamento continua mesmo com esta página fechada.', color: 'success' })
  } catch { /* The API helper reports errors. */ }
  finally { busy.value = false }
}

async function loadDetail(id: string) {
  if (details.value[id]?.result || loadingDetails.has(id)) return
  loadingDetails.add(id)
  failedDetails.delete(id)
  try { details.value[id] = await api<BacktestDetail>(`backtests/${id}`) }
  catch { failedDetails.add(id) }
  finally { loadingDetails.delete(id) }
}

async function open(id: string) {
  selectedId.value = id
  if (selectedJob.value?.status === 'completed') void loadDetail(id)
  await nextTick()
  resultPanel.value?.focus({ preventScroll: true })
  scrollToSection(resultPanel.value)
}

watch(() => selectedJob.value?.status, status => {
  if (status === 'completed' && !failedDetails.has(selectedId.value)) void loadDetail(selectedId.value)
})

async function toggleCompare(id: string, event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.checked) {
    compareIds.value = compareIds.value.filter(value => value !== id)
    return
  }
  if (compareIds.value.length >= 3) {
    input.checked = false
    toast.add({ title: 'Selecione até três testes para comparar', color: 'warning' })
    return
  }
  compareIds.value.push(id)
  await loadDetail(id)
  if (!details.value[id]?.result) compareIds.value = compareIds.value.filter(value => value !== id)
}

const curves = computed(() => {
  const job = details.value[selectedId.value]
  if (!job?.result) return []
  const baseline = job.result
  return [
    { id: job.id, name: job.definition.name, color: CHART.series[0], data: baseline.equity.map(point => [point.time, (point.equity / baseline.initialCapital - 1) * 100] as [number, number]) },
    { id: 'benchmark', name: 'Comprar e manter', color: CHART.benchmark, dashed: true, data: baseline.equity.map(point => [point.time, (point.benchmark / baseline.initialCapital - 1) * 100] as [number, number]) },
    ...compareIds.value.filter(id => id !== selectedId.value).flatMap(id => {
      const comparison = details.value[id]
      if (!comparison?.result) return []
      const { equity, initialCapital } = comparison.result
      return [{ id, name: `${comparison.definition.name} · ${testDate.format(comparison.options.start)}`, data: equity.map(point => [point.time, (point.equity / initialCapital - 1) * 100] as [number, number]) }]
    }),
  ]
})

async function retry(id: string) {
  retrying.value = id
  try {
    await api(`backtests/${id}/retry`, {})
    await refresh()
  } catch { /* The API helper reports errors. */ }
  finally { retrying.value = '' }
}

const isProcessing = (job: BacktestSummary) => ['queued', 'running'].includes(job.status)
</script>

<template>
  <PageHeading title="Testes históricos" description="Compare estratégias usando a mesma carteira de 40 ativos, com custos e períodos explícitos.">
    <NuxtLink to="/metodologia#backtests" class="text-link">Metodologia dos testes <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
  </PageHeading>
  <div class="page-stack">
    <section v-if="isAdmin" class="panel">
      <div class="panel-header"><h2>Configurar backtest</h2></div>
      <form class="panel-body" @submit.prevent="start" @invalid.capture="revealInvalid">
        <div class="backtest-form">
          <div class="bt-strategy">
            <label for="bt-strategy">Estratégia e versão</label>
            <AppSelect id="bt-strategy" v-model="selectedVersion" :options="strategyOptions" :disabled="!state?.strategies.length" required />
          </div>
          <div>
            <label for="bt-start">Início (UTC)</label>
            <input id="bt-start" v-model="startDate" type="date" min="2026-10-03" :max="endDate || lastDay" required />
          </div>
          <div>
            <label for="bt-end">Fim (UTC)</label>
            <input id="bt-end" v-model="endDate" type="date" :min="startDate" :max="latestEnd" required />
          </div>
          <div class="form-group bt-capital">
            <label for="bt-capital">Capital inicial (USDT)</label>
            <input id="bt-capital" v-model.number="capital" type="number" min="50" max="100000000" step="any" required aria-describedby="bt-capital-helper" />
            <small id="bt-capital-helper">Mínimo de 50 USDT, dividido igualmente entre os 40 ativos.</small>
          </div>
          <details class="bt-costs" :open="costsOpen" @toggle="costsOpen = ($event.target as HTMLDetailsElement).open">
            <summary>
              <UIcon name="i-lucide-chevron-right" class="bt-costs-chevron" aria-hidden="true" />
              <span>Custos simulados</span>
              <span class="bt-costs-values">taxa {{ money(Number(fee) || 0) }}% · slippage {{ money(Number(slippage) || 0) }}%</span>
            </summary>
            <div class="bt-costs-fields">
              <div class="form-group">
                <label for="bt-fee">Taxa por ordem (%)</label>
                <input id="bt-fee" v-model.number="fee" type="number" min="0" max="5" step="0.01" required aria-describedby="bt-costs-helper" />
              </div>
              <div class="form-group">
                <label for="bt-slippage">Slippage (%)</label>
                <input id="bt-slippage" v-model.number="slippage" type="number" min="0" max="5" step="0.01" required aria-describedby="bt-costs-helper" />
              </div>
              <p id="bt-costs-helper" class="meta-text">Entre 0 e 5% cada. Aplicados a todas as compras e vendas simuladas.</p>
            </div>
          </details>
        </div>
        <div class="section-actions">
          <NuxtLink v-if="!state?.strategies.length" to="/estrategias" class="text-link mr-auto">Criar uma estratégia <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          <p v-else class="helper">Escolha até 180 dias completos. As ordens são simuladas na abertura da vela seguinte ao sinal.</p>
          <UButton type="submit" icon="i-lucide-play" :loading="busy" :disabled="!selectedVersion">Executar backtest</UButton>
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Testes registrados</h2>
          <p>Marque até três testes concluídos para adicionar suas curvas ao resultado aberto.</p>
        </div>
        <span v-if="compareIds.length" class="tag">{{ compareIds.length }} {{ compareIds.length === 1 ? 'selecionado' : 'selecionados' }}</span>
      </div>
      <div v-if="!state && error" class="loading-line" role="status">Testes indisponíveis.</div>
      <LoadingSkeleton v-else-if="!state" :count="3" label="Carregando testes…" />
      <div v-else-if="!jobs.length" class="empty-state">
        <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-flask-conical" /></span>
        <h3>Nenhum teste histórico</h3>
        <p>{{ isAdmin ? 'Escolha uma estratégia e um período para executar o primeiro teste.' : 'Os resultados aparecerão aqui quando o laboratório registrar seus primeiros testes.' }}</p>
      </div>
      <div v-else class="table-wrap">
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
            <tr v-for="job in jobs" :key="job.id" :class="{ 'selected-test': selectedId === job.id }" role="row">
              <td role="cell" class="table-identity">
                <strong>{{ job.definition.name }}</strong>
                <span class="meta-text block mt-1">{{ job.definition.interval }} · {{ money(job.options.initialCapital) }} USDT</span>
              </td>
              <td role="cell" class="muted" data-label="Período">
                <span class="whitespace-nowrap">{{ testDate.format(job.options.start) }}</span> a <span class="whitespace-nowrap">{{ testDate.format(job.options.end) }}</span>
              </td>
              <td role="cell">
                <StatusBadge :status="job.status" />
                <span v-if="isProcessing(job)" class="test-progress-wrap">
                  <progress class="test-progress" :value="job.progress" max="100" :aria-label="`Progresso de ${job.definition.name}`" />
                  <span v-if="job.status === 'running'" class="test-progress-value" aria-hidden="true">{{ Math.round(job.progress) }}%</span>
                </span>
                <span v-if="job.error" class="block text-xs negative mt-1 max-w-48">{{ job.error }}</span>
              </td>
              <td role="cell" class="align-right cell-primary" data-label="Retorno líquido" :class="{ positive: (job.metrics?.returnPct ?? 0) > 0, negative: (job.metrics?.returnPct ?? 0) < 0 }">
                {{ percent(job.metrics?.returnPct) }}
                <span class="mobile-only meta-text">retorno líquido</span>
              </td>
              <td role="cell" class="align-right muted" data-label="Drawdown">{{ job.metrics ? `${money(job.metrics.maxDrawdownPct)}%` : '—' }}</td>
              <td role="cell" class="comparison-cell">
                <label class="compare-check">
                  <input type="checkbox" :aria-label="`Comparar ${job.definition.name}`" :disabled="job.status !== 'completed' || loadingDetails.has(job.id)" :checked="compareIds.includes(job.id)" @change="toggleCompare(job.id, $event)" />
                  <span>Comparar</span>
                </label>
              </td>
              <td role="cell" class="table-action align-right">
                <button v-if="job.status === 'failed' && isAdmin" type="button" class="text-link" :disabled="Boolean(retrying)" @click="retry(job.id)">{{ retrying === job.id ? 'Reenviando…' : 'Tentar novamente' }}</button>
                <button
                  v-else
                  type="button"
                  class="text-link"
                  :aria-current="selectedId === job.id ? 'true' : undefined"
                  @click="open(job.id)"
                >{{ job.status === 'completed' ? 'Ver resultado' : 'Ver status' }} <span class="sr-only">de {{ job.definition.name }}</span><UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="selectedJob" ref="resultPanel" tabindex="-1" class="result-panel page-stack" aria-label="Resultado selecionado">
      <div v-if="!result" class="panel">
        <div class="panel-header"><h2>{{ selectedJob.definition.name }}</h2><StatusBadge :status="selectedJob.status" /></div>
        <div class="panel-body">
          <p v-if="failedDetails.has(selectedId)" class="helper" role="alert">Não foi possível carregar o resultado.</p>
          <p v-else class="helper" role="status">{{ selectedJob.error ?? (selectedJob.status === 'completed' ? 'Carregando resultado…' : 'O resultado estará disponível quando o processamento terminar.') }}</p>
          <button v-if="failedDetails.has(selectedId)" type="button" class="text-link" @click="loadDetail(selectedId)">Carregar novamente</button>
        </div>
      </div>
      <template v-else>
        <div class="result-heading">
          <div>
            <h2>{{ selectedJob.definition.name }}</h2>
            <p class="helper">{{ testDate.format(selectedJob.options.start) }} a {{ testDate.format(selectedJob.options.end) }} (UTC) · Velas de {{ selectedJob.definition.interval }} · Custos incluídos</p>
          </div>
          <div class="result-exports">
            <UButton :to="`/api/lab/backtests/${selectedId}/export?format=csv`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Operações CSV</UButton>
            <UButton :to="`/api/lab/backtests/${selectedId}/export`" external color="neutral" variant="outline" size="sm" icon="i-lucide-braces">Resultado JSON</UButton>
          </div>
        </div>
        <dl class="metrics-grid" data-tilt aria-label="Métricas do resultado">
          <div class="metric-card"><dt class="metric-top">Retorno líquido</dt><dd class="metric-value" :class="{ positive: result.returnPct > 0, negative: result.returnPct < 0 }"><CountUp :key="selectedId" :value="result.returnPct" :format="percent" /></dd><dd class="metric-foot">{{ money(result.netPnl) }} USDT</dd></div>
          <div class="metric-card"><dt class="metric-top">Drawdown máximo</dt><dd class="metric-value"><CountUp :key="selectedId" :value="result.maxDrawdownPct" :format="rate" /></dd><dd class="metric-foot">Maior queda a partir de um pico</dd></div>
          <div class="metric-card"><dt class="metric-top">Taxa de acerto</dt><dd class="metric-value"><template v-if="result.winRate === null">—</template><CountUp v-else :key="selectedId" :value="result.winRate" :format="rate" /></dd><dd class="metric-foot">{{ result.closedTrades }} operações encerradas</dd></div>
          <div class="metric-card"><dt class="metric-top">Comprar e manter</dt><dd class="metric-value" :class="{ positive: result.benchmarkReturnPct > 0, negative: result.benchmarkReturnPct < 0 }"><CountUp :key="selectedId" :value="result.benchmarkReturnPct" :format="percent" /></dd><dd class="metric-foot">Mesma carteira e capital inicial</dd></div>
        </dl>
        <section class="panel">
          <div class="panel-header"><div><h2>Retorno acumulado</h2><p>Variação percentual sobre o capital inicial de cada teste.</p></div></div>
          <div class="panel-body">
            <ClientOnly>
              <LineChart :series="curves" percentage :height="316" />
              <template #fallback><div class="loading-line" role="status">Preparando gráfico…</div></template>
            </ClientOnly>
          </div>
        </section>
        <section class="panel">
          <div class="panel-header">
            <h2>Registro e reprodução</h2>
            <UButton :to="`/api/lab/backtests/${selectedId}/data`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Exportar dados de entrada</UButton>
          </div>
          <div class="panel-body reproduction">
            <dl class="detail-list">
              <div class="detail-row"><dt>Taxas simuladas</dt><dd>{{ money(result.totalFees) }} USDT</dd></div>
              <div class="detail-row"><dt>Fator de lucro</dt><dd>{{ result.profitFactor === null ? 'Não definido' : money(result.profitFactor) }}</dd></div>
              <div class="detail-row"><dt>Versão do motor</dt><dd>{{ result.engineVersion }}</dd></div>
              <div class="detail-row"><dt>Ativos com observação de cobertura</dt><dd>{{ coverage.length }}</dd></div>
            </dl>
            <ul v-if="coverage.length" class="small-info coverage-list">
              <li v-for="row in coverage" :key="row.symbol"><strong>{{ row.symbol }}</strong> · {{ row.warning }}</li>
            </ul>
            <div><p class="field-label">SHA-256 dos dados</p><pre class="code-block">{{ result.dataHash }}</pre></div>
            <p class="helper">As posições ainda abertas são avaliadas pelo último fechamento disponível. O patrimônio também inclui o saldo em caixa.</p>
          </div>
        </section>
      </template>
    </section>
  </div>
</template>

<style scoped>
.backtest-form { display: grid; grid-template-columns: minmax(0, 1.45fr) repeat(2, minmax(0, 1fr)); gap: .9rem 1rem; }
.selected-test { background: color-mix(in srgb, var(--accent) 8%, var(--panel)); }
.test-progress-wrap { display: flex; align-items: center; gap: .5rem; margin-top: .55rem; }
.test-progress { display: block; width: 6rem; max-width: 100%; height: .35rem; accent-color: var(--accent); }
.test-progress-value { color: var(--muted); font-family: var(--font-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
/* Custos simulados: ao lado do capital, com o título alinhado ao campo (desce a altura do rótulo). */
.bt-costs { grid-column: 2 / -1; align-self: start; margin-top: calc(.8125rem * 1.55 + .45rem); border: 1px solid var(--line-soft); border-radius: var(--radius-control); background: rgb(255 255 255 / .012); }
.bt-costs summary { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .6rem; min-height: 2.75rem; padding: .5rem .8rem; color: var(--muted); font-size: .8125rem; font-weight: 520; cursor: pointer; list-style: none; border-radius: inherit; }
.bt-costs summary::-webkit-details-marker { display: none; }
.bt-costs summary:hover { color: var(--text); }
.bt-costs-chevron { flex: none; color: var(--faint); transition: transform .16s ease-out; }
.bt-costs[open] .bt-costs-chevron { transform: rotate(90deg); }
.bt-costs-values { margin-inline-start: auto; color: var(--faint); font-family: var(--font-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
.bt-costs-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem 1rem; padding: .25rem .8rem .9rem; }
.bt-costs-fields > p { grid-column: 1 / -1; }
.bt-costs:has(:user-invalid) { border-color: rgb(255 154 166 / .4); }
.bt-costs:has(:user-invalid) .bt-costs-fields > p { color: var(--red); }
.comparison-cell { text-align: center; }
.compare-check { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.75rem; margin: 0; }
.compare-check span { display: none; }
.result-heading, .result-exports { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.result-heading { justify-content: space-between; }
.result-heading h2 { font-size: 1.5rem; margin-bottom: .35rem; }
.result-panel { padding-top: .45rem; }
.reproduction { display: grid; gap: 1rem; }
.coverage-list { display: grid; gap: .35rem; }
@container (min-width: 42rem) and (max-width: 49rem) {
  .backtest-table { --table-padding: .45rem; }
  .backtest-table td { font-size: .8125rem; }
}
@container (max-width: 42rem) {
  .compare-check span { display: inline; }
  /* Comparar e abrir o resultado ficam juntos, numa linha própria. */
  .backtest-table tbody tr::after { order: 4; flex-basis: 100%; height: 0; content: ''; }
  .backtest-table td.comparison-cell, .backtest-table td.table-action { order: 5; }
  .backtest-table .compare-check { min-height: 2.25rem; }
  .backtest-table .test-progress-wrap { display: inline-flex; vertical-align: middle; margin: 0 0 0 .5rem; }
}
@media (pointer: coarse) {
  .backtest-table .compare-check { min-height: 2.75rem; }
}
@media (max-width: 42rem) {
  .backtest-form { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .bt-strategy, .bt-capital, .bt-costs { grid-column: 1 / -1; }
  .bt-costs { margin-top: 0; }
}
@media (prefers-reduced-motion: reduce) { .bt-costs-chevron { transition: none; } }
</style>
