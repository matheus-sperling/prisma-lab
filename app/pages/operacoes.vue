<script setup lang="ts">
import type { ExperimentRow } from '#shared/types/api'
import { dateTime, money, percent, price } from '../utils/format'

const { state, canManage, api, refresh, error } = useLab()
const market = useMarket()
const toast = useToast()
const route = useRoute()
const router = useRouter()
// Modo "Novo experimento demo": a página troca de conteúdo, como em Estratégias. A Visão geral
// abre direto nele com ?novo=1.
const creating = ref(route.query.novo === '1')
const name = ref('')
const version = ref('')
const budget = ref(1000)
const busy = ref(false)
const filter = ref('')
const strategyOptions = computed(() => state.value?.strategies.length
  ? state.value.strategies.map(row => ({ label: `${row.name} · ${row.definition.interval} · v${row.currentVersion}`, value: row.versionId }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const filterOptions = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(state.value?.experiments ?? []).map(row => ({ label: row.experiment.name, value: row.experiment.id }))])
const createInput = useTemplateRef<HTMLInputElement>('createInput')
// Só encerrar pede confirmação: vende as posições e não tem volta. Pausar e retomar acontecem na
// hora e podem ser desfeitos pelo aviso.
const closing = ref<ExperimentRow | null>(null)
// Experimento com uma ação de pausar/retomar em andamento.
const pending = ref('')

watchEffect(() => {
  if (!version.value && state.value?.strategies.length) version.value = state.value.strategies[0]!.versionId
})

const pricedPositions = computed(() => state.value?.positions.map(row => {
  const quantity = Number(row.quantity)
  const value = quantity * (market.quotes.value[row.symbol]?.price ?? Number(row.markPrice))
  return { ...row, quantity, value, pnl: value - Number(row.costBasis) }
}) ?? [])
const positions = computed(() => pricedPositions.value.filter(row => row.quantity > 0 && (!filter.value || row.experimentId === filter.value)))
const runs = computed(() => {
  const records = state.value?.experiments ?? []
  const summaries = new Map(records.map(row => [row.experiment.id, { equity: 0, open: 0 }]))
  for (const position of pricedPositions.value) {
    const metrics = summaries.get(position.experimentId)
    if (!metrics) continue
    metrics.equity += Number(position.cash) + position.value
    if (position.quantity > 0) metrics.open++
  }
  return records.map(row => {
    const { equity, open } = summaries.get(row.experiment.id)!
    const capital = Number(row.experiment.budget)
    return { ...row, equity, open, returnPct: capital ? (equity - capital) / capital * 100 : null }
  })
})
const activeCount = computed(() => runs.value.filter(row => row.experiment.status !== 'closed').length)
// O que impede iniciar o experimento agora, com o caminho para resolver. Nulo quando pode iniciar.
const createBlocked = computed<{ message: string; to?: string; link?: string } | null>(() => {
  const settings = state.value?.settings
  if (!state.value || !settings) return null
  if (!state.value.strategies.length || !version.value) return { message: 'Crie uma estratégia antes de iniciar um experimento.', to: '/estrategias', link: 'Criar uma estratégia' }
  if (!settings.credentialsReady) return { message: 'Conecte a conta Binance Demo para reservar capital.', to: '/configuracoes#conexao', link: 'Configurar conexão' }
  if (!settings.environmentAllowsTrading) return { message: 'Este ambiente ainda não permite envios demo.', to: '/configuracoes#execucao', link: 'Abrir controle de execução' }
  if (activeCount.value >= 5) return { message: 'O limite de cinco experimentos abertos foi atingido. Encerre um para iniciar outro.' }
  return null
})
const createHint = computed(() => state.value?.settings.tradingEnabled
  ? 'O capital fica reservado assim que o experimento começa.'
  : 'O experimento começa agora, mas só envia ordens quando o controle geral de execução for habilitado.')
const experimentName = (id: string) => state.value?.experiments.find(row => row.experiment.id === id)?.experiment.name ?? 'Experimento'

async function openCreate() {
  await switchView(() => { creating.value = true })
  createInput.value?.focus()
}

function closeCreate() {
  return switchView(async () => {
    creating.value = false
    // Recarregar a página não reabre o formulário.
    if (route.query.novo) await router.replace({ query: { ...route.query, novo: undefined } })
  })
}

async function create() {
  busy.value = true
  try {
    const definition = state.value?.strategies.find(row => row.versionId === version.value)
    await api('experiments', {
      name: name.value.trim() || `${definition?.name ?? 'Experimento'} · ${definition?.definition.interval ?? '1h'}`,
      strategyVersionId: version.value,
      budget: budget.value,
    })
    await refresh()
    await closeCreate()
    toast.add({ title: 'Experimento demo criado', description: 'O orçamento foi reservado separadamente das outras estratégias.', color: 'success' })
  } catch { /* The API helper reports errors. */ }
  finally { busy.value = false }
}

async function setEntries(row: ExperimentRow, action: 'pause' | 'resume', undoable = true) {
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
        actions: [{ label: 'Desfazer', color: 'neutral' as const, variant: 'outline' as const, onClick: () => { void setEntries(row, action === 'pause' ? 'resume' : 'pause', false) } }],
      }),
    })
  } catch { /* The API helper reports errors; the button stays available to retry. */ }
  finally { pending.value = '' }
}

async function close() {
  if (!closing.value) return
  busy.value = true
  try {
    await api(`experiments/${closing.value.experiment.id}/action`, { action: 'close' })
    closing.value = null
    await refresh()
  } catch { /* Allow retry in the same dialog. */ }
  finally { busy.value = false }
}
</script>

<template>
  <PageHeading
    :title="creating && canManage ? 'Novo experimento demo' : 'Operações demo'"
    :description="creating && canManage ? 'Escolha a estratégia e o orçamento. O capital fica reservado só para este experimento.' : 'Acompanhe seus experimentos com saldo virtual, posições e histórico de ordens.'"
  >
    <UButton v-if="canManage && !creating" icon="i-lucide-plus" @click="openCreate">Novo experimento demo</UButton>
    <UButton v-else-if="canManage" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="busy" @click="closeCreate">Voltar</UButton>
  </PageHeading>
  <div class="page-stack">
    <div v-if="state && !state.settings.credentialsReady" class="notice">
      <UIcon name="i-lucide-unplug" aria-hidden="true" />
      <span class="notice-message">A conta Binance Demo precisa estar conectada para enviar ordens.</span>
      <NuxtLink v-if="canManage" to="/configuracoes#conexao" class="text-link">Configurar conexão <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-if="state?.settings.lastWorkerError" class="notice error-notice" role="status">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <span class="notice-message">{{ state.settings.lastWorkerError }}</span>
    </div>
    <section v-if="creating && canManage" id="novo-experimento" class="panel">
      <div class="panel-header"><h2>Orçamento e estratégia</h2></div>
      <form class="panel-body" @submit.prevent="create">
        <div class="form-grid">
          <div class="form-group">
            <label for="demo-name">Nome do experimento <span class="meta-text">(opcional)</span></label>
            <input id="demo-name" ref="createInput" v-model="name" placeholder="RSI 1h · novembro" minlength="3" maxlength="90" aria-describedby="name-helper" />
            <small id="name-helper">De 3 a 90 caracteres. Em branco, usa o nome da estratégia e o intervalo.</small>
          </div>
          <div class="form-group">
            <label for="demo-strategy">Estratégia e versão</label>
            <AppSelect id="demo-strategy" v-model="version" :options="strategyOptions" :disabled="!state?.strategies.length" required />
          </div>
          <div class="form-group">
            <label for="demo-budget">Orçamento total (USDT)</label>
            <input id="demo-budget" v-model.number="budget" type="number" min="200" max="100000000" step="any" required aria-describedby="budget-helper" />
            <small id="budget-helper">Mínimo de 200 USDT. O valor sai do saldo disponível da conta Demo e pertence só a este experimento.</small>
          </div>
          <div class="allocation-preview">
            <div><span>Reserva por ativo</span><strong>{{ money(Number(budget) / 40) }} <small>USDT</small></strong></div>
            <p>40 partes iguais · Sem alavancagem</p>
          </div>
        </div>
        <div class="section-actions">
          <div class="helper create-status" role="status">
            <p>{{ createBlocked?.message ?? createHint }}</p>
            <NuxtLink v-if="createBlocked?.to" :to="createBlocked.to" class="text-link">{{ createBlocked.link }} <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          </div>
          <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="closeCreate">Cancelar</UButton>
          <UButton type="submit" :loading="busy" :disabled="!state || Boolean(createBlocked)" icon="i-lucide-play">Reservar capital e iniciar</UButton>
        </div>
      </form>
    </section>

    <template v-if="!creating || !canManage">
      <section aria-labelledby="experimentos-heading" class="experiment-section">
        <div class="experiment-heading">
          <h2 id="experimentos-heading">Experimentos</h2>
          <span v-if="state" class="meta-text">{{ activeCount }} de 5 abertos</span>
        </div>
        <div v-if="!state && error" class="panel loading-line" role="status">Experimentos indisponíveis.</div>
        <LoadingSkeleton v-else-if="!state" variant="cards" :count="2" class="experiment-grid" label="Carregando experimentos…" />
        <div v-else-if="runs.length" class="experiment-grid">
          <article v-for="row in runs" :key="row.experiment.id" class="panel experiment-card">
            <div class="experiment-card-heading">
              <div>
                <h3>{{ row.experiment.name }}</h3>
                <p class="meta-text">{{ row.definition.name }} · {{ row.definition.interval }} · {{ dateTime(row.experiment.createdAt, true) }}</p>
              </div>
              <StatusBadge :status="row.experiment.status" />
            </div>
            <dl class="run-metrics">
              <div><dt>Patrimônio</dt><dd>{{ money(row.equity) }} <small>USDT</small></dd></div>
              <div><dt>Retorno</dt><dd :class="{ positive: (row.returnPct ?? 0) > 0, negative: (row.returnPct ?? 0) < 0 }">{{ percent(row.returnPct) }}</dd></div>
              <div><dt>Posições</dt><dd>{{ row.open }}</dd></div>
            </dl>
            <p v-if="row.experiment.reason" class="helper experiment-reason">{{ row.experiment.reason }}</p>
            <div class="experiment-card-actions">
              <div class="meta-text">
                <p>{{ row.experiment.lastProcessedAt ? 'Verificado ' + dateTime(row.experiment.lastProcessedAt) : 'Aguardando processamento' }}</p>
                <p v-if="row.experiment.manualInterventions">{{ row.experiment.manualInterventions }} {{ row.experiment.manualInterventions === 1 ? 'intervenção manual' : 'intervenções manuais' }}</p>
              </div>
              <div v-if="canManage && row.experiment.status !== 'closed'" class="flex flex-wrap gap-1">
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :loading="pending === row.experiment.id"
                  :disabled="busy || Boolean(pending)"
                  @click="setEntries(row, row.experiment.status === 'paused' ? 'resume' : 'pause')"
                >{{ row.experiment.status === 'paused' ? 'Retomar entradas' : 'Pausar entradas' }}</UButton>
                <UButton color="error" variant="ghost" size="xs" :disabled="busy || Boolean(pending)" @click="closing = row">Encerrar</UButton>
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
        <div class="panel-header positions-heading">
          <h2>Posições abertas</h2>
          <div class="experiment-filter">
            <label for="experiment-filter" class="sr-only">Filtrar posições e ordens por experimento</label>
            <AppSelect id="experiment-filter" v-model="filter" :options="filterOptions" />
          </div>
        </div>
        <div v-if="!state && error" class="loading-line" role="status">Posições indisponíveis.</div>
        <LoadingSkeleton v-else-if="!state" :count="3" label="Carregando posições…" />
        <div v-else-if="!positions.length" class="empty-state">
          <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-layers" /></span>
          <h3>Nenhuma posição aberta</h3>
          <p>{{ filter ? 'Este experimento não tem moedas em carteira agora.' : 'As moedas compradas pelos experimentos demo aparecem aqui com custo, preço atual e resultado.' }}</p>
        </div>
        <div v-else class="table-wrap">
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
                <td role="cell" class="muted table-name cell-desktop" data-label="Experimento">{{ experimentName(position.experimentId) }}</td>
                <td role="cell" class="align-right" data-label="Qtd.">{{ money(position.quantity, 8) }}</td>
                <td role="cell" class="align-right" data-label="Preço médio">{{ price(Number(position.costBasis) / position.quantity) }}</td>
                <td role="cell" class="align-right" data-label="Valor atual">{{ money(position.value) }}</td>
                <td role="cell" class="align-right cell-primary" :class="{ positive: position.pnl > 0, negative: position.pnl < 0 }" data-label="Resultado aberto (USDT)">
                  {{ money(position.pnl) }}
                  <span class="mobile-only meta-text">resultado aberto</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section id="historico" class="panel">
        <div class="panel-header"><h2>Histórico de ordens</h2><span class="meta-text">{{ filter ? experimentName(filter) : 'Binance Spot Demo' }}</span></div>
        <OrdersTable :experiment-id="filter" />
      </section>
    </template>
  </div>

  <ConfirmDialog
    :open="Boolean(closing)"
    :busy="busy"
    danger
    title="Encerrar este experimento?"
    description="As posições deste experimento serão vendidas a mercado na conta demo. Resíduos abaixo do mínimo da Binance serão identificados no resultado. O encerramento não pode ser desfeito."
    confirm-label="Encerrar experimento"
    @close="closing = null"
    @confirm="close"
  />
</template>

<style scoped>
.allocation-preview { display: grid; align-content: center; gap: .25rem; padding: .75rem .95rem; border: 1px solid var(--line); border-radius: .625rem; background: var(--field); }
.allocation-preview > div { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .2rem .6rem; align-items: baseline; }
.allocation-preview span, .allocation-preview p { color: var(--muted); font-size: .8125rem; }
.allocation-preview strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
.allocation-preview small { color: var(--faint); font-size: .75rem; }
.experiment-heading { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; align-items: baseline; margin-bottom: .75rem; }
.experiment-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.experiment-card { display: flex; flex-direction: column; min-width: 0; padding: var(--panel-padding); }
.experiment-card-heading, .experiment-card-actions { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: .6rem .75rem; }
.experiment-card-heading > div { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
.experiment-card-heading h3 { font-size: 1.125rem; }
.experiment-card-heading p { margin-top: .35rem; }
.run-metrics { display: grid; grid-template-columns: 1.3fr 1fr .6fr; gap: .5rem; padding-block: .85rem; margin-top: .75rem; border-top: 1px solid var(--line); }
.run-metrics > div { min-width: 0; }
.run-metrics dt { color: var(--muted); font-size: .8125rem; }
.run-metrics dd { font-size: 1.1875rem; font-weight: 620; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.run-metrics dd small { color: var(--faint); font-size: .75rem; font-weight: 480; }
.experiment-reason { padding-bottom: .75rem; }
.experiment-card-actions { margin-top: auto; padding-top: .65rem; border-top: 1px solid var(--line); align-items: center; }
.experiment-filter { width: min(100%, 16rem); }
.create-status { display: grid; justify-items: start; gap: .1rem; }
.create-status .text-link { margin-block: -.4rem -.6rem; }
@media (max-width: 62rem) { .experiment-grid { grid-template-columns: minmax(0, 1fr); } }
/* Celular: data de verificação em cima e os botões do experimento grandes, dividindo a largura;
   o filtro de posições desce para baixo do título. */
@media (max-width: 35rem) {
  .experiment-card-heading h3 { font-size: 1.0625rem; }
  .run-metrics dd { font-size: 1.0625rem; }
  .experiment-card-actions { display: grid; gap: .6rem; }
  .experiment-card-actions > .flex { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .experiment-card-actions > .flex > * { width: 100%; justify-content: center; min-height: 2.75rem; font-size: .875rem; border: 1px solid var(--line); }
  .positions-heading .experiment-filter { width: 100%; }
}
</style>
