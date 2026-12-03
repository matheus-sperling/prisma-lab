<script setup lang="ts">
import { formatMoney, formatPrice } from '../utils/format'
const { state, api, refresh, canManage, error } = useLab(), market = useMarket(), toast = useToast()
const selectedExperiment = useState<string>('selected-experiment', () => '')
const side = ref<'BUY' | 'SELL'>('BUY'), isConfirmOpen = ref(false), isBusy = ref(false)
const sides = [
  { value: 'BUY', label: 'Comprar', icon: 'i-lucide-arrow-up-right', tone: 'green' },
  { value: 'SELL', label: 'Vender', icon: 'i-lucide-arrow-down-right', tone: 'red' },
] as const
const fills = computed(() => state.value?.experiments.filter(row => ['active', 'paused'].includes(row.experiment.status)) ?? [])
const experimentOptions = computed(() => [
  { label: fills.value.length ? 'Escolha um experimento' : 'Nenhum disponível', value: '' },
  ...fills.value.map(row => ({ label: row.experiment.name, value: row.experiment.id })),
])
const selectedFill = computed(() => fills.value.find(row => row.experiment.id === selectedExperiment.value))
const balance = computed(() => state.value?.positions.find(item => item.experimentId === selectedExperiment.value && item.symbol === market.symbol.value))
const asset = computed(() => market.symbol.value.replace('USDT', ''))
const ticker = computed(() => market.tickers.value[market.symbol.value])
const blocked = computed(() => {
  const settings = state.value?.settings
  if (!settings?.hasDemoCredentials) return 'Configure a conexão com a Binance Demo para enviar ordens.'
  if (!settings.isTradingAllowedHere || !settings.isTradingEnabled) return 'O envio de ordens demo está suspenso nas configurações.'
  if (!fills.value.length) return 'Crie um experimento demo para reservar capital.'
  if (!selectedFill.value) return 'Selecione um experimento ativo ou pausado.'
  if (!balance.value) return 'Não há reserva deste ativo no experimento.'
  if (side.value === 'SELL') return Number(balance.value.quantity) > 0 ? '' : 'Este experimento não tem posição para vender.'
  if (selectedFill.value.experiment.status === 'paused') return 'As novas compras estão pausadas neste experimento.'
  if (Number(balance.value.quantity) > 0) return 'Já existe uma posição aberta neste ativo.'
  return Number(balance.value.cash) > 0 ? '' : 'O caixa reservado para este ativo está zerado.'
})
const isAllowed = computed(() => canManage.value && !blocked.value)
const requestId = ref('')
function confirm() { requestId.value = crypto.randomUUID(); isConfirmOpen.value = true }
async function send() {
  isBusy.value = true
  try { const order = await api<{ status: string; lastError: string | null }>('orders/manual', { experimentId: selectedExperiment.value, symbol: market.symbol.value, side: side.value, requestId: requestId.value }); toast.add({ title: order.status === 'FILLED' ? 'Operação demo executada' : 'Ordem registrada', description: order.lastError ?? 'O estado confirmado está no histórico de operações.', color: order.status === 'REJECTED' ? 'error' : 'success' }); isConfirmOpen.value = false; await refresh() } catch { /* O useLab já mostra o erro; o mesmo idRequisicao fica para tentar de novo. */ } finally { isBusy.value = false }
}
</script>

<template>
  <section id="order-demo" class="panel order-panel">
    <div class="panel-header">
      <h2>Ordem demo</h2>
      <UIcon name="i-lucide-flask-conical" class="meta-text text-lg" aria-hidden="true" />
    </div>
    <div v-if="!state" class="loading-line" role="status">{{ error ? 'Ordem demo indisponível.' : 'Aguardando dados do laboratório…' }}</div>
    <div v-else-if="!canManage" class="panel-body">
      <p class="help">Seu acesso é de leitura. Acompanhe as execuções no histórico de ordens.</p>
      <NuxtLink to="/operacoes" class="text-link">Ver operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-else class="panel-body order-form">
      <SegmentedControl v-model="side" :options="sides" block label="Tipo de operação" />
      <div class="form-group">
        <label for="order-experiment">Experimento</label>
        <AppSelect id="order-experiment" v-model="selectedExperiment" :options="experimentOptions" :is-disabled="!fills.length" />
      </div>
      <dl class="detail-list order-summary">
        <div class="detail-row"><dt>Par</dt><dd>{{ asset }} / USDT</dd></div>
        <div class="detail-row"><dt>Tipo de ordem</dt><dd>A mercado</dd></div>
        <div class="detail-row"><dt>Preço de referência</dt><dd class="numeric">{{ ticker ? formatPrice(ticker.price) : '—' }}</dd></div>
        <div class="detail-row"><dt>Caixa reservado</dt><dd class="numeric">{{ balance ? formatMoney(balance.cash) : '—' }} <span class="unit">USDT</span></dd></div>
        <div class="detail-row"><dt>Posição do experimento</dt><dd class="numeric">{{ balance ? formatPrice(balance.quantity) : '—' }} <span class="unit">{{ asset }}</span></dd></div>
      </dl>
      <UButton
        block
        class="order-send"
        :color="side === 'BUY' ? 'success' : 'error'"
        :disabled="!isAllowed"
        :icon="side === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'"
        @click="confirm">{{ side === 'BUY' ? 'Comprar' : 'Vender' }} {{ asset }}</UButton>
      <div v-if="blocked" class="compact-info">
        <UIcon name="i-lucide-info" aria-hidden="true" />
        <div>
          <p>{{ blocked }}</p>
          <NuxtLink
            v-if="!state.settings.hasDemoCredentials || !state.settings.isTradingAllowedHere || !state.settings.isTradingEnabled"
            :to="state.settings.hasDemoCredentials ? '/configuracoes#execucao' : '/configuracoes#conexao'"
            class="text-link">
            Abrir configurações <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink v-else-if="!fills.length" to="/operacoes" class="text-link">
            Abrir operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </div>
      <p v-else class="help">A operação usa a reserva desta moeda. A intervenção manual fica registrada na pesquisa.</p>
    </div>
    <ConfirmDialog
      :is-open="isConfirmOpen"
      :is-busy="isBusy"
      :title="`${side === 'BUY' ? 'Comprar' : 'Vender'} ${asset} na Demo?`"
      :description="side === 'BUY'
        ? `Usar até ${formatMoney(Number(balance?.cash ?? 0) / 1.01)} USDT da reserva deste experimento. A execução será a mercado, com preço confirmado pela Binance Demo.`
        : `Vender a posição de ${formatPrice(balance?.quantity)} pertencente a este experimento. A operação será registrada como intervenção manual.`"
      confirm-label="Enviar ordem demo"
      @close="isConfirmOpen = false"
      @confirm="send" />
  </section>
</template>

<style scoped>
/* No desktop o boleto acompanha o gráfico durante a rolagem. */
@media (min-width: 77.01rem) { .order-panel { position: sticky; top: 5rem; } }
.order-form { display: grid; gap: 1rem; }
.order-summary { padding-inline: .9rem; border: 1px solid var(--soft-line); border-radius: var(--control-radius); background: rgb(255 255 255 / .015); }
.order-summary dd { font-size: .8125rem; }
.order-summary .unit { color: var(--dimmed); font-family: var(--font-sans); font-size: .6875rem; letter-spacing: .04em; }
.order-send:disabled { opacity: 1; background: rgb(255 255 255 / .03); color: var(--dimmed); box-shadow: inset 0 0 0 1px var(--line); }
.compact-info .text-link { margin-block: 0 -.5rem; }
</style>
