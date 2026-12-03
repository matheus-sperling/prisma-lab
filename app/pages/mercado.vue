<script setup lang="ts">
const market = useMarket()
const { state } = useLab()
const getSymbolLabel = computed(() => market.symbol.value.replace('USDT', ' / USDT'))
const symbolOrders = computed(() => state.value?.orders.filter(order => order.symbol === market.symbol.value).length)
</script>
<template>
  <div class="live-market-page">
    <PageTitle title="Mercado ao vivo" description="Acompanhe preços da Binance Spot, indicadores e execuções da conta Demo." />
    <div class="page-stack">
      <div class="chart-layout">
        <MarketPanel />
        <OrderPanel />
      </div>
      <section class="panel">
        <div class="panel-header">
          <div>
            <h2>Ordens de {{ getSymbolLabel }}</h2>
            <p>As marcações de compra e venda usam os preços confirmados na Binance Demo.</p>
          </div>
          <span v-if="symbolOrders !== undefined" class="meta-text">{{ symbolOrders }} {{ symbolOrders === 1 ? 'ordem' : 'ordens' }}</span>
        </div>
        <OrderTable :symbol="market.symbol.value" :limit="20" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.live-market-page { --chart-height: 27rem; --chart-height-mobile: 23rem; }
</style>
