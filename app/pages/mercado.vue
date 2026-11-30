<script setup lang="ts">
const mercado = useMercado()
const { estado } = useLab()
const rotuloSimbolo = computed(() => mercado.simbolo.value.replace('USDT', ' / USDT'))
const ordensDoSimbolo = computed(() => estado.value?.ordens.filter(ordem => ordem.simbolo === mercado.simbolo.value).length)
</script>
<template>
  <div class="pagina-mercado-ao-vivo">
    <TituloPagina titulo="Mercado ao vivo" descricao="Acompanhe preços da Binance Spot, indicadores e execuções da conta Demo." />
    <div class="pagina-pilha">
      <div class="grafico-disposicao">
        <PainelMercado />
        <PainelOrdem />
      </div>
      <section class="painel">
        <div class="painel-cabecalho">
          <div>
            <h2>Ordens de {{ rotuloSimbolo }}</h2>
            <p>As marcações de compra e venda usam os preços confirmados na Binance Demo.</p>
          </div>
          <span v-if="ordensDoSimbolo !== undefined" class="texto-meta">{{ ordensDoSimbolo }} {{ ordensDoSimbolo === 1 ? 'ordem' : 'ordens' }}</span>
        </div>
        <TabelaOrdens :simbolo="mercado.simbolo.value" :limite="20" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.pagina-mercado-ao-vivo { --altura-grafico: 27rem; --altura-grafico-celular: 23rem; }
</style>
