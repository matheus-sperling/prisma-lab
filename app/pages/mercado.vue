<script setup lang="ts">
const market = useMarket()
const { state } = useLab()
</script>
<template>
  <div class="live-market-page">
    <div class="page-heading">
      <div>
        <h1>Mercado ao vivo</h1>
        <p>Acompanhe os preços, os indicadores e as operações demo no gráfico.</p>
      </div>
    </div>
    <div class="chart-layout"><MarketPanel /><OrderPanel standalone /></div>
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Operações de {{ market.symbol.value.replace('USDT', ' / USDT') }}</h2>
          <p>As marcações no gráfico usam os preços das execuções confirmadas na Binance Demo.</p>
        </div>
        <span class="tag">{{ state?.orders.filter(order => order.symbol === market.symbol.value).length ?? 0 }} ordens</span>
      </div>
      <OrdersTable :symbol="market.symbol.value" :limit="20" />
    </section>
  </div>
</template>
<style scoped>.live-market-page :deep(.market-chart){height:520px}@media(max-width:760px){.live-market-page :deep(.market-chart){height:400px}}</style>
