<script setup lang="ts">
import type { ExperimentRow } from '#shared/types/api'
import { formatDateTime, formatMoney, formatPercent, formatPrice } from '../utils/format'

const { state, canManage, api, refresh, error } = useLab()
const market = useMarket()
const toast = useToast()
const route = useRoute()
const router = useRouter()
// Modo "Novo experimento demo": a página troca de conteúdo, como em Estratégias. A Visão geral
// abre direto nele com ?novo=1.
const isCreating = ref(route.query.novo === '1')
const name = ref('')
const version = ref('')
const budget = ref(1000)
const isBusy = ref(false)
const filter = ref('')
const strategyOptions = computed(() => state.value?.strategies.length
  ? state.value.strategies.map(row => ({ label: `${row.name} · ${row.definition.interval} · v${row.currentVersion}`, value: row.versionId }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const filterOptions = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(state.value?.experiments ?? []).map(row => ({ label: row.experiment.name, value: row.experiment.id }))])
const createField = useTemplateRef<HTMLInputElement>('createField')
// Só encerrar pede confirmação: vende as posições e não tem volta. Pausar e retomar acontecem na
// hora e podem ser desfeitos pelo aviso.
const closingTarget = ref<ExperimentRow | null>(null)
// Experimento com uma ação de pausar/retomar em andamento.
const pending = ref('')

watchEffect(() => {
  if (!version.value && state.value?.strategies.length) version.value = state.value.strategies[0]!.versionId
})

const pricedPositions = computed(() => state.value?.positions.map(row => {
  const quantity = Number(row.quantity)
  const value = quantity * (market.tickers.value[row.symbol]?.price ?? Number(row.markPrice))
  return { ...row, quantity, value, result: value - Number(row.costBasis) }
}) ?? [])
const positions = computed(() => pricedPositions.value.filter(row => row.quantity > 0 && (!filter.value || row.experimentId === filter.value)))
const experimentRows = computed(() => {
  const rows = state.value?.experiments ?? []
  const summaries = new Map(rows.map(row => [row.experiment.id, { equity: 0, openPositionCount: 0 }]))
  for (const position of pricedPositions.value) {
    const metrics = summaries.get(position.experimentId)
    if (!metrics) continue
    metrics.equity += Number(position.cash) + position.value
    if (position.quantity > 0) metrics.openPositionCount++
  }
  return rows.map(row => {
    const { equity, openPositionCount } = summaries.get(row.experiment.id)!
    const capital = Number(row.experiment.budget)
    return { ...row, equity, openPositionCount, returnPercent: capital ? (equity - capital) / capital * 100 : null }
  })
})
const openExperimentCount = computed(() => experimentRows.value.filter(row => row.experiment.status !== 'closed').length)
// O que impede iniciar o experimento agora, com o caminho para resolver. Nulo quando pode iniciar.
const isCreationBlocked = computed<{ message: string; to?: string; linkLabel?: string } | null>(() => {
  const settings = state.value?.settings
  if (!state.value || !settings) return null
  if (!state.value.strategies.length || !version.value) return { message: 'Crie uma estratégia antes de iniciar um experimento.', to: '/estrategias', linkLabel: 'Criar uma estratégia' }
  if (!settings.hasDemoCredentials) return { message: 'Conecte a conta Binance Demo para reservar capital.', to: '/configuracoes#conexao', linkLabel: 'Configurar conexão' }
  if (!settings.isTradingAllowedHere) return { message: 'Este ambiente ainda não permite envios demo.', to: '/configuracoes#execucao', linkLabel: 'Abrir controle de execução' }
  if (openExperimentCount.value >= 5) return { message: 'O limite de cinco experimentos abertos foi atingido. Encerre um para iniciar outro.' }
  return null
})
const creationHint = computed(() => state.value?.settings.isTradingEnabled
  ? 'O capital fica reservado assim que o experimento começa.'
  : 'O experimento começa agora, mas só envia ordens quando o controle geral de execução for habilitado.')
const experimentName = (id: string) => state.value?.experiments.find(row => row.experiment.id === id)?.experiment.name ?? 'Experimento'

async function openCreation() {
  await switchView(() => { isCreating.value = true })
  createField.value?.focus()
}

function closeCreation() {
  return switchView(async () => {
    isCreating.value = false
    // Recarregar a página não reabre o formulário.
    if (route.query.novo) await router.replace({ query: { ...route.query, novo: undefined } })
  })
}

async function create() {
  isBusy.value = true
  try {
    const definition = state.value?.strategies.find(row => row.versionId === version.value)
    await api('experiments', {
      name: name.value.trim() || `${definition?.name ?? 'Experimento'} · ${definition?.definition.interval ?? '1h'}`,
      strategyVersionId: version.value,
      budget: budget.value,
    })
    await refresh()
    await closeCreation()
    toast.add({ title: 'Experimento demo criado', description: 'O orçamento foi reservado separadamente das outras estratégias.', color: 'success' })
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { isBusy.value = false }
}

async function toggleEntries(row: ExperimentRow, action: 'pause' | 'resume', undoable = true) {
  pending.value = row.experiment.id
  try {
    await api(`experiments/${row.experiment.id}/action`, { action })
    await refresh()
    toast.add({
      title: action === 'pause' ? 'Entradas pausadas' : 'Entradas retomadas',
      description: action === 'pause'
        ? `${row.experiment.name}: as saídas pelas regras continuam valendo para as posições abertas.`
        : `${row.experiment.name} volta a avaliar compras no próximo fechamento de vela.`,
      color: 'success',
      ...(undoable && {
        duration: 8000,
        actions: [{ label: 'Desfazer', color: 'neutral' as const, variant: 'outline' as const, onClick: () => { void toggleEntries(row, action === 'pause' ? 'resume' : 'pause', false) } }],
      }),
    })
  } catch { /* O useLab já mostra o erro; o botão continua disponível para tentar de novo. */ }
  finally { pending.value = '' }
}

async function close() {
  if (!closingTarget.value) return
  isBusy.value = true
  try {
    await api(`experiments/${closingTarget.value.experiment.id}/action`, { action: 'close' })
    closingTarget.value = null
    await refresh()
  } catch { /* O diálogo continua aberto para tentar de novo. */ }
  finally { isBusy.value = false }
}
</script>

<template>
  <PageTitle
    :title="isCreating && canManage ? 'Novo experimento demo' : 'Operações demo'"
    :description="isCreating && canManage ? 'Escolha a estratégia e o orçamento. O capital fica reservado só para este experimento.' : 'Acompanhe seus experimentos com saldo virtual, posições e histórico de ordens.'">
    <UButton v-if="canManage && !isCreating" icon="i-lucide-plus" @click="openCreation">Novo experimento demo</UButton>
    <UButton v-else-if="canManage" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="isBusy" @click="closeCreation">Voltar</UButton>
  </PageTitle>
  <div class="page-stack">
    <div v-if="state && !state.settings.hasDemoCredentials" class="notice">
      <UIcon name="i-lucide-unplug" aria-hidden="true" />
      <span class="notice-message">A conta Binance Demo precisa estar conectada para enviar ordens.</span>
      <NuxtLink v-if="canManage" to="/configuracoes#conexao" class="text-link">Configurar conexão <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-if="state?.settings.lastWorkerError" class="notice notice-error" role="status">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <span class="notice-message">{{ state.settings.lastWorkerError }}</span>
    </div>
    <section v-if="isCreating && canManage" id="new-experiment" class="panel">
      <div class="panel-header"><h2>Orçamento e estratégia</h2></div>
      <form class="panel-body" @submit.prevent="create">
        <div class="form-grid">
          <div class="form-group">
            <label for="demo-name">Nome do experimento <span class="meta-text">(opcional)</span></label>
            <input id="demo-name" ref="createField" v-model="name" placeholder="RSI 1h · novembro" minlength="3" maxlength="90" aria-describedby="name-help" />
            <small id="name-help">De 3 a 90 caracteres. Em branco, usa o nome da estratégia e o intervalo.</small>
          </div>
          <div class="form-group">
            <label for="demo-strategy">Estratégia e versão</label>
            <AppSelect id="demo-strategy" v-model="version" :options="strategyOptions" :is-disabled="!state?.strategies.length" required />
          </div>
          <div class="form-group">
            <label for="demo-budget">Orçamento total (USDT)</label>
            <input id="demo-budget" v-model.number="budget" type="number" min="200" max="100000000" step="any" required aria-describedby="budget-help" />
            <small id="budget-help">Mínimo de 200 USDT. O valor sai do saldo disponível da conta Demo e pertence só a este experimento.</small>
          </div>
          <div class="allocation-preview">
            <div><span>Reserva por ativo</span><strong>{{ formatMoney(Number(budget) / 40) }} <small>USDT</small></strong></div>
            <p>40 partes iguais · Sem alavancagem</p>
          </div>
        </div>
        <div class="section-actions">
          <div class="help creation-status" role="status">
            <p>{{ isCreationBlocked?.message ?? creationHint }}</p>
            <NuxtLink v-if="isCreationBlocked?.to" :to="isCreationBlocked.to" class="text-link">{{ isCreationBlocked.linkLabel }} <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          </div>
          <UButton type="button" color="neutral" variant="outline" :disabled="isBusy" @click="closeCreation">Cancelar</UButton>
          <UButton type="submit" :loading="isBusy" :disabled="!state || Boolean(isCreationBlocked)" icon="i-lucide-play">Reservar capital e iniciar</UButton>
        </div>
      </form>
    </section>

    <template v-if="!isCreating || !canManage">
      <section aria-labelledby="experiments-title" class="experiment-section">
        <div class="experiment-header">
          <h2 id="experiments-title">Experimentos</h2>
          <span v-if="state" class="meta-text">{{ openExperimentCount }} de 5 abertos</span>
        </div>
        <div v-if="!state && error" class="panel loading-line" role="status">Experimentos indisponíveis.</div>
        <LoadingSkeleton v-else-if="!state" variant="cards" :quantity="2" class="experiment-grid" label="Carregando experimentos…" />
        <div v-else-if="experimentRows.length" class="experiment-grid">
          <article v-for="row in experimentRows" :key="row.experiment.id" class="panel experiment-card">
            <div class="experiment-card-header">
              <div>
                <h3>{{ row.experiment.name }}</h3>
                <p class="meta-text">{{ row.definition.name }} · {{ row.definition.interval }} · {{ formatDateTime(row.experiment.createdAt, true) }}</p>
              </div>
              <StatusBadge :status="row.experiment.status" />
            </div>
            <dl class="fill-metrics">
              <div><dt>Patrimônio</dt><dd>{{ formatMoney(row.equity) }} <small>USDT</small></dd></div>
              <div><dt>Retorno</dt><dd :class="{ positive: (row.returnPercent ?? 0) > 0, negative: (row.returnPercent ?? 0) < 0 }">{{ formatPercent(row.returnPercent) }}</dd></div>
              <div><dt>Posições</dt><dd>{{ row.openPositionCount }}</dd></div>
            </dl>
            <p v-if="row.experiment.reason" class="help experiment-reason">{{ row.experiment.reason }}</p>
            <div class="experiment-card-actions">
              <div class="meta-text">
                <p>{{ row.experiment.lastProcessedAt ? 'Verificado ' + formatDateTime(row.experiment.lastProcessedAt) : 'Aguardando processamento' }}</p>
                <p v-if="row.experiment.manualInterventionCount">{{ row.experiment.manualInterventionCount }} {{ row.experiment.manualInterventionCount === 1 ? 'intervenção manual' : 'intervenções manuais' }}</p>
              </div>
              <div v-if="canManage && row.experiment.status !== 'closed'" class="flex flex-wrap gap-1">
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :loading="pending === row.experiment.id"
                  :disabled="isBusy || Boolean(pending)"
                  @click="toggleEntries(row, row.experiment.status === 'paused' ? 'resume' : 'pause')">{{ row.experiment.status === 'paused' ? 'Retomar entradas' : 'Pausar entradas' }}</UButton>
                <UButton color="error" variant="ghost" size="xs" :disabled="isBusy || Boolean(pending)" @click="closingTarget = row">Encerrar</UButton>
              </div>
            </div>
          </article>
        </div>
        <div v-else class="panel empty-state">
          <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-flask-conical" /></span>
          <h3>Nenhum experimento demo</h3>
          <p>{{ canManage ? 'Conecte a Binance Demo e escolha uma estratégia para começar. Cada teste tem um orçamento próprio, dividido entre os 40 ativos.' : 'Os experimentos e suas posições aparecerão aqui quando o laboratório começar a operar na Demo.' }}</p>
          <NuxtLink to="/backtests" class="text-link">Explorar testes históricos <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header positions-header">
          <h2>Posições abertas</h2>
          <div class="experiment-filter">
            <label for="experiment-filter-select" class="sr-only">Filtrar posições e ordens por experimento</label>
            <AppSelect id="experiment-filter-select" v-model="filter" :options="filterOptions" />
          </div>
        </div>
        <div v-if="!state && error" class="loading-line" role="status">Posições indisponíveis.</div>
        <LoadingSkeleton v-else-if="!state" :quantity="3" label="Carregando posições…" />
        <div v-else-if="!positions.length" class="empty-state">
          <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-layers" /></span>
          <h3>Nenhuma posição aberta</h3>
          <p>{{ filter ? 'Este experimento não tem moedas em carteira agora.' : 'As moedas compradas pelos experimentos demo aparecem aqui com custo, preço atual e resultado.' }}</p>
        </div>
        <div v-else class="table-wrapper">
          <table class="data-table responsive-table" role="table" aria-label="Posições abertas">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Ativo</th>
                <th scope="col" role="columnheader">Experimento</th>
                <th scope="col" role="columnheader" class="align-right">Quantidade</th>
                <th scope="col" role="columnheader" class="align-right">Preço médio (USDT)</th>
                <th scope="col" role="columnheader" class="align-right">Valor atual (USDT)</th>
                <th scope="col" role="columnheader" class="align-right">Resultado aberto (USDT)</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="position in positions" :key="`${position.experimentId}-${position.symbol}`" role="row">
                <td role="cell" class="table-identity">
                  <div class="table-coin">
                    <CoinAvatar :asset="position.symbol.replace('USDT', '')" small />
                    <div class="table-name"><strong>{{ position.symbol.replace('USDT', ' / USDT') }}</strong><small class="mobile-only">{{ experimentName(position.experimentId) }}</small></div>
                  </div>
                </td>
                <td role="cell" class="muted table-name desktop-cell" data-label="Experimento">{{ experimentName(position.experimentId) }}</td>
                <td role="cell" class="align-right" data-label="Qtd.">{{ formatMoney(position.quantity, 8) }}</td>
                <td role="cell" class="align-right" data-label="Preço médio">{{ formatPrice(Number(position.costBasis) / position.quantity) }}</td>
                <td role="cell" class="align-right" data-label="Valor atual">{{ formatMoney(position.value) }}</td>
                <td role="cell" class="align-right main-cell" :class="{ positive: position.result > 0, negative: position.result < 0 }" data-label="Resultado aberto (USDT)">
                  {{ formatMoney(position.result) }}
                  <span class="mobile-only meta-text">resultado aberto</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section id="historico" class="panel">
        <div class="panel-header"><h2>Histórico de ordens</h2><span class="meta-text">{{ filter ? experimentName(filter) : 'Binance Spot Demo' }}</span></div>
        <OrderTable :experiment-id="filter" />
      </section>
    </template>
  </div>

  <ConfirmDialog
    :is-open="Boolean(closingTarget)"
    :is-busy="isBusy"
    is-danger
    title="Encerrar este experimento?"
    description="As posições deste experimento serão vendidas a mercado na conta demo. Resíduos abaixo do mínimo da Binance serão identificados no resultado. O encerramento não pode ser desfeito."
    confirm-label="Encerrar experimento"
    @close="closingTarget = null"
    @confirm="close" />
</template>

<style scoped>
.allocation-preview { display: grid; align-content: center; gap: .25rem; padding: .75rem .95rem; border: 1px solid var(--line); border-radius: .625rem; background: var(--field); }
.allocation-preview > div { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .2rem .6rem; align-items: baseline; }
.allocation-preview span, .allocation-preview p { color: var(--muted); font-size: .8125rem; }
.allocation-preview strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
.allocation-preview small { color: var(--dimmed); font-size: .75rem; }
.experiment-header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; align-items: baseline; margin-bottom: .75rem; }
.experiment-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.experiment-card { display: flex; flex-direction: column; min-width: 0; padding: var(--panel-gap); }
.experiment-card-header, .experiment-card-actions { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: .6rem .75rem; }
.experiment-card-header > div { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
.experiment-card-header h3 { font-size: 1.125rem; }
.experiment-card-header p { margin-top: .35rem; }
.fill-metrics { display: grid; grid-template-columns: 1.3fr 1fr .6fr; gap: .5rem; padding-block: .85rem; margin-top: .75rem; border-top: 1px solid var(--line); }
.fill-metrics > div { min-width: 0; }
.fill-metrics dt { color: var(--muted); font-size: .8125rem; }
.fill-metrics dd { font-size: 1.1875rem; font-weight: 620; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.fill-metrics dd small { color: var(--dimmed); font-size: .75rem; font-weight: 480; }
.experiment-reason { padding-bottom: .75rem; }
.experiment-card-actions { margin-top: auto; padding-top: .65rem; border-top: 1px solid var(--line); align-items: center; }
.experiment-filter { width: min(100%, 16rem); }
.creation-status { display: grid; justify-items: start; gap: .1rem; }
.creation-status .text-link { margin-block: -.4rem -.6rem; }
@media (max-width: 62rem) { .experiment-grid { grid-template-columns: minmax(0, 1fr); } }
/* Celular: data de verificação em cima e os botões do experimento grandes, dividindo a largura;
   o filtro de posições desce para baixo do título. */
@media (max-width: 35rem) {
  .experiment-card-header h3 { font-size: 1.0625rem; }
  .fill-metrics dd { font-size: 1.0625rem; }
  .experiment-card-actions { display: grid; gap: .6rem; }
  .experiment-card-actions > .flex { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .experiment-card-actions > .flex > * { width: 100%; justify-content: center; min-height: 2.75rem; font-size: .875rem; border: 1px solid var(--line); }
  .positions-header .experiment-filter { width: 100%; }
}
</style>
