<script setup lang="ts">
import type { Order } from '#shared/types/api'
import { dateTime, money, price } from '../utils/format'

const props = defineProps<{ limit?: number; experimentId?: string; symbol?: string }>()
const { state, error } = useLab()
const inspected = ref<Order | null>(null)
const detailContent = useDialogFocus(() => Boolean(inspected.value))
const rows = computed(() => state.value?.orders.filter(row =>
  (!props.experimentId || row.experimentId === props.experimentId) && (!props.symbol || row.symbol === props.symbol),
).slice(0, props.limit ?? 200) ?? [])
const name = (id: string) => state.value?.experiments.find(row => row.experiment.id === id)?.experiment.name ?? 'Experimento'
const assetPair = (symbol: string) => symbol.replace('USDT', ' / USDT')
const sideLabel = (side: Order['side']) => side === 'BUY' ? 'Compra' : 'Venda'
</script>

<template>
  <div v-if="!state" class="loading-line" role="status">
    {{ error ? 'Histórico de ordens indisponível.' : 'Carregando histórico de ordens…' }}
  </div>
  <div v-else-if="!rows.length" class="empty-state">
    <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-arrow-left-right" /></span>
    <h3>{{ experimentId || symbol ? 'Nenhuma ordem neste filtro' : 'Ainda não há ordens demo' }}</h3>
    <p>{{ experimentId || symbol ? 'As ordens correspondentes aparecerão aqui assim que forem registradas.' : 'As ordens e execuções aparecerão aqui quando os experimentos enviarem operações à Binance Demo.' }}</p>
  </div>
  <div v-else class="table-wrap">
    <table class="data-table responsive-table" role="table" aria-label="Ordens demo">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">Ativo / experimento</th>
          <th scope="col" role="columnheader">Operação</th>
          <th scope="col" role="columnheader" class="align-right">Preço (USDT)</th>
          <th scope="col" role="columnheader" class="align-right">Quantidade</th>
          <th scope="col" role="columnheader">Status</th>
          <th scope="col" role="columnheader">Horário</th>
          <th scope="col" role="columnheader"><span class="sr-only">Detalhes</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="order in rows" :key="order.id" role="row">
          <td role="cell" class="table-identity">
            <div class="table-coin">
              <CoinAvatar :asset="order.symbol.replace('USDT', '')" small />
              <div class="table-name">
                <strong>{{ assetPair(order.symbol) }}</strong>
                <small>{{ name(order.experimentId) }}<span v-if="order.source === 'MANUAL'"> · manual</span></small>
              </div>
            </div>
          </td>
          <td role="cell" data-label="Operação">
            <span class="order-direction" :class="order.side === 'BUY' ? 'positive' : 'negative'">
              <UIcon :name="order.side === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
              {{ sideLabel(order.side) }}
            </span>
          </td>
          <td role="cell" class="align-right" data-label="Preço (USDT)">{{ Number(order.executedQty) > 0 ? price(Number(order.executedQuote) / Number(order.executedQty)) : '—' }}</td>
          <td role="cell" class="align-right" data-label="Quantidade">{{ Number(order.executedQty) > 0 ? money(order.executedQty, 6) : '—' }}</td>
          <td role="cell" data-label="Status"><StatusBadge :status="order.status" /></td>
          <td role="cell" class="muted" data-label="Horário">{{ dateTime(order.createdAt) }}</td>
          <td role="cell" class="table-action align-right">
            <button type="button" class="text-link" @click="inspected = order">Ver motivo</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <UModal
    :open="Boolean(inspected)"
    :title="inspected ? `${sideLabel(inspected.side)} de ${assetPair(inspected.symbol)}` : undefined"
    :description="inspected?.reason"
    :content="detailContent"
    @update:open="!$event && (inspected = null)"
  >
    <template #body>
      <template v-if="inspected">
        <div class="detail-row"><span>Experimento</span><span>{{ name(inspected.experimentId) }}</span></div>
        <div class="detail-row"><span>Status da ordem</span><StatusBadge :status="inspected.status" /></div>
        <div class="detail-row"><span>Horário</span><span>{{ dateTime(inspected.createdAt) }}</span></div>
        <p v-if="inspected.lastError" class="small-info error-notice mt-3" role="status">{{ inspected.lastError }}</p>
      </template>
    </template>
  </UModal>
</template>

<style scoped>
.order-direction { display: inline-flex; align-items: center; gap: .3rem; }
.order-direction .iconify { flex: none; }
</style>
