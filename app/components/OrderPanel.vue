<script setup lang="ts">
import { money, price } from '../utils/format'
const { state, api, refresh, canManage, error } = useLab(), market = useMarket(), toast = useToast()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const side = ref<'BUY' | 'SELL'>('BUY'), confirmOpen = ref(false), busy = ref(false)
const sides = [
  { value: 'BUY', label: 'Comprar', icon: 'i-lucide-arrow-up-right', tone: 'green' },
  { value: 'SELL', label: 'Vender', icon: 'i-lucide-arrow-down-right', tone: 'red' },
] as const
const runs = computed(() => state.value?.experiments.filter(row => ['active', 'paused'].includes(row.experiment.status)) ?? [])
const experimentOptions = computed(() => [
  { label: runs.value.length ? 'Escolha um experimento' : 'Nenhum disponível', value: '' },
  ...runs.value.map(row => ({ label: row.experiment.name, value: row.experiment.id })),
])
const selectedRun = computed(() => runs.value.find(row => row.experiment.id === selectedExperiment.value))
const bucket = computed(() => state.value?.positions.find(item => item.experimentId === selectedExperiment.value && item.symbol === market.symbol.value))
const asset = computed(() => market.symbol.value.replace('USDT', ''))
const ticker = computed(() => market.quotes.value[market.symbol.value])
const blocked = computed(() => {
  const settings = state.value?.settings
  if (!settings?.credentialsReady) return 'Configure a conexão com a Binance Demo para enviar ordens.'
  if (!settings.environmentAllowsTrading || !settings.tradingEnabled) return 'O envio de ordens demo está suspenso nas configurações.'
  if (!runs.value.length) return 'Crie um experimento demo para reservar capital.'
  if (!selectedRun.value) return 'Selecione um experimento ativo ou pausado.'
  if (!bucket.value) return 'Não há reserva deste ativo no experimento.'
  if (side.value === 'SELL') return Number(bucket.value.quantity) > 0 ? '' : 'Este experimento não tem posição para vender.'
  if (selectedRun.value.experiment.status === 'paused') return 'As novas compras estão pausadas neste experimento.'
  if (Number(bucket.value.quantity) > 0) return 'Já existe uma posição aberta neste ativo.'
  return Number(bucket.value.cash) > 0 ? '' : 'O caixa reservado para este ativo está zerado.'
})
const allowed = computed(() => canManage.value && !blocked.value)
const requestId = ref('')
function confirm() { requestId.value = crypto.randomUUID(); confirmOpen.value = true }
async function send() {
  busy.value = true
  try { const order = await api<{ status: string; lastError: string | null }>('orders/manual', { experimentId: selectedExperiment.value, symbol: market.symbol.value, side: side.value, requestId: requestId.value }); toast.add({ title: order.status === 'FILLED' ? 'Operação demo executada' : 'Ordem registrada', description: order.lastError ?? 'O estado confirmado está no histórico de operações.', color: order.status === 'REJECTED' ? 'error' : 'success' }); confirmOpen.value = false; await refresh() } catch { /* The error toast comes from the API helper. Keep the same request ID for retry. */ } finally { busy.value = false }
}
</script>

<template>
  <section id="ordem-demo" class="panel order-panel">
    <div class="panel-header">
      <h2>Ordem demo</h2>
      <UIcon name="i-lucide-flask-conical" class="meta-text text-lg" aria-hidden="true" />
    </div>
    <div v-if="!state" class="loading-line" role="status">{{ error ? 'Ordem demo indisponível.' : 'Aguardando dados do laboratório…' }}</div>
    <div v-else-if="!canManage" class="panel-body">
      <p class="helper">Seu acesso é de leitura. Acompanhe as execuções no histórico de ordens.</p>
      <NuxtLink to="/operacoes" class="text-link">Ver operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-else class="panel-body order-form">
      <SegmentControl v-model="side" :options="sides" block label="Tipo de operação" />
      <div class="form-group">
        <label for="order-experiment">Experimento</label>
        <AppSelect id="order-experiment" v-model="selectedExperiment" :options="experimentOptions" :disabled="!runs.length" />
      </div>
      <dl class="detail-list order-summary">
        <div class="detail-row"><dt>Par</dt><dd>{{ asset }} / USDT</dd></div>
        <div class="detail-row"><dt>Tipo de ordem</dt><dd>A mercado</dd></div>
        <div class="detail-row"><dt>Preço de referência</dt><dd class="numeric">{{ ticker ? price(ticker.price) : '—' }}</dd></div>
        <div class="detail-row"><dt>Caixa reservado</dt><dd class="numeric">{{ bucket ? money(bucket.cash) : '—' }} <span class="unit">USDT</span></dd></div>
        <div class="detail-row"><dt>Posição do experimento</dt><dd class="numeric">{{ bucket ? price(bucket.quantity) : '—' }} <span class="unit">{{ asset }}</span></dd></div>
      </dl>
      <UButton
        block
        class="order-submit"
        :color="side === 'BUY' ? 'success' : 'error'"
        :disabled="!allowed"
        :icon="side === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'"
        @click="confirm"
      >{{ side === 'BUY' ? 'Comprar' : 'Vender' }} {{ asset }}</UButton>
      <div v-if="blocked" class="small-info">
        <UIcon name="i-lucide-info" aria-hidden="true" />
        <div>
          <p>{{ blocked }}</p>
          <NuxtLink
            v-if="!state.settings.credentialsReady || !state.settings.environmentAllowsTrading || !state.settings.tradingEnabled"
            :to="state.settings.credentialsReady ? '/configuracoes#execucao' : '/configuracoes#conexao'"
            class="text-link"
          >
            Abrir configurações <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink v-else-if="!runs.length" to="/operacoes" class="text-link">
            Abrir operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </div>
      <p v-else class="helper">A operação usa a reserva desta moeda. A intervenção manual fica registrada na pesquisa.</p>
    </div>
    <ConfirmDialog
      :open="confirmOpen"
      :busy="busy"
      :title="`${side === 'BUY' ? 'Comprar' : 'Vender'} ${asset} na Demo?`"
      :description="side === 'BUY'
        ? `Usar até ${money(Number(bucket?.cash ?? 0) / 1.01)} USDT da reserva deste experimento. A execução será a mercado, com preço confirmado pela Binance Demo.`
        : `Vender a posição de ${price(bucket?.quantity)} pertencente a este experimento. A operação será registrada como intervenção manual.`"
      confirm-label="Enviar ordem demo"
      @close="confirmOpen = false"
      @confirm="send"
    />
  </section>
</template>

<style scoped>
/* No desktop o boleto acompanha o gráfico durante a rolagem. */
@media (min-width: 77.01rem) { .order-panel { position: sticky; top: 5rem; } }
.order-form { display: grid; gap: 1rem; }
.order-summary { padding-inline: .9rem; border: 1px solid var(--line-soft); border-radius: var(--radius-control); background: rgb(255 255 255 / .015); }
.order-summary dd { font-size: .8125rem; }
.order-summary .unit { color: var(--faint); font-family: var(--font-sans); font-size: .6875rem; letter-spacing: .04em; }
.order-submit:disabled { opacity: 1; background: rgb(255 255 255 / .03); color: var(--faint); box-shadow: inset 0 0 0 1px var(--line); }
.small-info .text-link { margin-block: 0 -.5rem; }
</style>
