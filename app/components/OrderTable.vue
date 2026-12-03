<script setup lang="ts">
import type { Order } from '#shared/types/api'
import { formatDateTime, formatMoney, formatPrice } from '../utils/format'

const props = defineProps<{ limit?: number; experimentId?: string; symbol?: string }>()
const { state, error } = useLab()
const inspected = ref<Order | null>(null)
const detailContent = useDialogFocus(() => Boolean(inspected.value))
const rows = computed(() => state.value?.orders.filter(row =>
  (!props.experimentId || row.experimentId === props.experimentId) && (!props.symbol || row.symbol === props.symbol),
).slice(0, props.limit ?? 200) ?? [])
const name = (id: string) => state.value?.experiments.find(row => row.experiment.id === id)?.experiment.name ?? 'Experimento'
const assetPair = (pair: string) => pair.replace('USDT', ' / USDT')
const getSideLabel = (side: Order['side']) => side === 'BUY' ? 'Compra' : 'Venda'
</script>

<template>
  <div v-if="!state && error" class="loading-line" role="status">Histórico de ordens indisponível.</div>
  <LoadingSkeleton v-else-if="!state" label="Carregando histórico de ordens…" :quantity="Math.min(limit ?? 4, 4)" />
  <div v-else-if="!rows.length" class="empty-state">
    <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-arrow-left-right" /></span>
    <h3>{{ experimentId || symbol ? 'Nenhuma ordem neste filtro' : 'Ainda não há ordens demo' }}</h3>
    <p>{{ experimentId || symbol ? 'As ordens correspondentes aparecerão aqui assim que forem registradas.' : 'As ordens e execuções aparecerão aqui quando os experimentos enviarem operações à Binance Demo.' }}</p>
  </div>
  <div v-else class="table-wrapper">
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
          <td role="cell" class="desktop-cell" data-label="Operação">
            <span class="order-side" :class="order.side === 'BUY' ? 'positive' : 'negative'">
              <UIcon :name="order.side === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
              {{ getSideLabel(order.side) }}
            </span>
          </td>
          <td role="cell" class="align-right main-cell" data-label="Preço (USDT)">
            {{ Number(order.executedQuantity) > 0 ? formatPrice(Number(order.executedQuoteAmount) / Number(order.executedQuantity)) : '—' }}
            <span class="mobile-only order-side" :class="order.side === 'BUY' ? 'positive' : 'negative'">
              <UIcon :name="order.side === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
              {{ getSideLabel(order.side) }}
            </span>
          </td>
          <td role="cell" class="align-right" data-label="Qtd.">{{ Number(order.executedQuantity) > 0 ? formatMoney(order.executedQuantity, 6) : '—' }}</td>
          <td role="cell"><StatusBadge :status="order.status" /></td>
          <td role="cell" class="muted">{{ formatDateTime(order.createdAt) }}</td>
          <td role="cell" class="table-action align-right">
            <button type="button" class="text-link order-detail" data-press="overlay" @click="inspected = order"><span class="order-detail-label">Ver motivo</span><UIcon name="i-lucide-chevron-right" class="order-detail-icon" aria-hidden="true" /></button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <UModal
    :open="Boolean(inspected)"
    :title="inspected ? `${getSideLabel(inspected.side)} de ${assetPair(inspected.symbol)}` : undefined"
    :description="inspected?.reason"
    :content="detailContent"
    @update:open="!$event && (inspected = null)">
    <template #body>
      <template v-if="inspected">
        <dl class="detail-list">
          <div class="detail-row"><dt>Experimento</dt><dd>{{ name(inspected.experimentId) }}</dd></div>
          <div class="detail-row"><dt>Status da ordem</dt><dd><StatusBadge :status="inspected.status" /></dd></div>
          <div class="detail-row"><dt>Horário</dt><dd>{{ formatDateTime(inspected.createdAt) }}</dd></div>
        </dl>
        <p v-if="inspected.lastError" class="compact-info notice-error mt-3" role="status">{{ inspected.lastError }}</p>
      </template>
    </template>
  </UModal>
</template>

<style scoped>
.order-side { display: inline-flex; align-items: center; gap: .3rem; }
.order-side .iconify { flex: none; }
/* Na lista do celular, a operação fica embaixo do preço, à direita. */
.order-side.mobile-only { display: none; }
@container (max-width: 42rem) {
  .order-side.mobile-only { display: flex; justify-content: flex-end; margin-top: .15rem; font-family: var(--font-sans); font-size: .8125rem; }
  /* A linha inteira abre o motivo; a seta à direita indica o toque. */
  .responsive-table tbody tr { position: relative; padding-inline-end: 2.5rem; }
  .responsive-table td.table-action { display: contents; }
  .order-detail { position: absolute; inset: 0; z-index: 1; width: 100%; min-height: 0; justify-content: flex-end; padding-inline-end: .75rem; border-radius: 0; color: var(--dimmed); }
  .order-detail:hover { background: var(--highlight); color: var(--text); text-decoration: none; }
  .order-detail:focus-visible { outline-offset: -2px; }
  .order-detail-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
.order-detail-icon { display: none; }
@container (max-width: 42rem) {
  .order-detail-icon { display: block; font-size: 1.125rem; }
}
</style>
