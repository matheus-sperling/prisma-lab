<script setup lang="ts">
import { CARTEIRA, FONTE_CARTEIRA } from '#shared/dados/carteira'
import { formatarCompacto, formatarPercentual, formatarPreco } from '../utils/formatar'

const mercado = useMercado()
const busca = ref('')
const categoria = ref('')
const ordenacao = ref('classificacao')
const urlFonte = `https://docs.google.com/spreadsheets/d/${FONTE_CARTEIRA.idPlanilha}/edit#gid=170850356`
const versaoCarteira = FONTE_CARTEIRA.versao
const tamanhoCarteira = CARTEIRA.length
const categorias = [...new Set(CARTEIRA.map(moeda => moeda.categoria))].sort()
const normalizar = (valor: string) => valor.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
const filtradas = computed(() => {
  const termo = normalizar(busca.value)
  return CARTEIRA
    .filter(moeda => normalizar(`${moeda.nome} ${moeda.ativo} ${moeda.simbolo}`).includes(termo) && (!categoria.value || moeda.categoria === categoria.value))
    .map(moeda => ({ ...moeda, cotacao: mercado.cotacoes.value[moeda.simbolo] }))
    .sort((a, b) => {
      if (ordenacao.value === 'variacao') return ((b.cotacao?.variacaoPct ?? -Infinity) - (a.cotacao?.variacaoPct ?? -Infinity)) || a.classificacao - b.classificacao
      if (ordenacao.value === 'volume') return ((b.cotacao?.volumeCotacao ?? -Infinity) - (a.cotacao?.volumeCotacao ?? -Infinity)) || a.classificacao - b.classificacao
      return a.classificacao - b.classificacao
    })
})

const maiorVolume = computed(() => Math.max(1, ...filtradas.value.map(moeda => moeda.cotacao?.volumeCotacao ?? 0)))

function redefinir() {
  busca.value = ''
  categoria.value = ''
  ordenacao.value = 'classificacao'
}
async function abrirMercado(simbolo: string) {
  mercado.selecionar(simbolo)
  await navigateTo('/mercado')
}
</script>

<template>
  <TituloPagina titulo="Carteira de pesquisa" descricao="Quarenta criptomoedas selecionadas por volume negociado e frequência no ranking da Binance.">
    <UButton
      :to="urlFonte"
      target="_blank"
      rel="noopener noreferrer"
      color="neutral"
      variant="outline"
      trailing-icon="i-lucide-external-link"
    >Planilha de origem</UButton>
  </TituloPagina>
  <div class="pagina-pilha">
    <div class="carteira-fonte" data-superficie>
      <UIcon name="i-lucide-calendar-range" aria-hidden="true" />
      <p><strong>Seleção de 26/09 a 02/10/2026</strong><br>Composição fixa, incluindo stablecoins. As cotações acompanham o mercado da Binance Spot.</p>
      <span class="texto-meta">Versão {{ versaoCarteira }}</span>
    </div>
    <section class="painel">
      <div class="painel-cabecalho">
        <h2>Ativos da seleção</h2>
        <span class="texto-meta" role="status">{{ filtradas.length }} de {{ tamanhoCarteira }} ativos</span>
      </div>
      <div class="carteira-filtros">
        <div class="formulario-grupo">
          <label for="moeda-busca">Buscar ativo</label>
          <div class="carteira-busca">
            <UIcon name="i-lucide-search" aria-hidden="true" />
            <input id="moeda-busca" v-model="busca" type="search" placeholder="Nome ou símbolo" autocomplete="off" />
          </div>
        </div>
        <div class="formulario-grupo">
          <label for="moeda-categoria">Categoria</label>
          <SeletorApp id="moeda-categoria" v-model="categoria" :opcoes="[{ label: 'Todas', value: '' }, ...categorias.map(item => ({ label: item, value: item }))]" />
        </div>
        <div class="formulario-grupo">
          <label for="moeda-ordenacao">Ordenar por</label>
          <SeletorApp id="moeda-ordenacao" v-model="ordenacao" :opcoes="[{ label: 'Ranking original', value: 'classificacao' }, { label: 'Variação 24h', value: 'variacao' }, { label: 'Volume atual', value: 'volume' }]" />
        </div>
      </div>
      <div v-if="filtradas.length" class="tabela-envoltorio">
        <table class="tabela-dados tabela-responsiva carteira-tabela" role="table" aria-label="Carteira de pesquisa" data-linhas="simples">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Ranking</th>
              <th scope="col" role="columnheader">Criptomoeda</th>
              <th scope="col" role="columnheader">Categoria</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Preço (USDT)</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Variação 24h</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Volume 24h (USDT)</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Aparições</th>
              <th scope="col" role="columnheader"><span class="sr-only">Gráfico</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr v-for="moeda in filtradas" :key="moeda.simbolo" role="row">
              <td role="cell" class="celula-desktop" data-rotulo="Ranking"><span class="classificacao" :class="{ destaque: moeda.classificacao <= 3 }">{{ String(moeda.classificacao).padStart(2, '0') }}</span></td>
              <td role="cell" class="tabela-identidade">
                <div class="tabela-moeda">
                  <AvatarMoeda :ativo="moeda.ativo" pequeno />
                  <div class="tabela-nome">
                    <strong>{{ moeda.nome }}</strong>
                    <small class="celula-desktop">{{ moeda.ativo }} / USDT</small>
                    <small class="so-celular"><span class="classificacao-em-linha" :class="{ destaque: moeda.classificacao <= 3 }">{{ String(moeda.classificacao).padStart(2, '0') }}</span> {{ moeda.ativo }} · {{ moeda.categoria }}</small>
                  </div>
                </div>
              </td>
              <td role="cell" class="celula-desktop" data-rotulo="Categoria" :title="moeda.descricao"><span class="etiqueta">{{ moeda.categoria }}</span></td>
              <td role="cell" class="alinhar-direita celula-principal" data-rotulo="Preço (USDT)">
                {{ moeda.cotacao ? formatarPreco(moeda.cotacao.preco) : '—' }}
                <span v-if="moeda.cotacao" class="ficha so-celular" :class="{ positivo: moeda.cotacao.variacaoPct > 0, negativo: moeda.cotacao.variacaoPct < 0 }">{{ formatarPercentual(moeda.cotacao.variacaoPct) }}</span>
              </td>
              <td role="cell" class="alinhar-direita celula-desktop" data-rotulo="Variação 24h">
                <span v-if="moeda.cotacao" class="ficha" :class="{ positivo: moeda.cotacao.variacaoPct > 0, negativo: moeda.cotacao.variacaoPct < 0 }">{{ formatarPercentual(moeda.cotacao.variacaoPct) }}</span>
                <span v-else class="suave">—</span>
              </td>
              <td role="cell" class="alinhar-direita celula-desktop" data-rotulo="Volume 24h (USDT)">
                <span class="volume-celula">
                  {{ moeda.cotacao ? formatarCompacto(moeda.cotacao.volumeCotacao) : '—' }}
                  <span class="volume-barra" aria-hidden="true"><i :style="{ width: `${moeda.cotacao ? Math.max(3, moeda.cotacao.volumeCotacao / maiorVolume * 100) : 0}%` }" /></span>
                </span>
              </td>
              <td role="cell" class="alinhar-direita suave celula-desktop" data-rotulo="Aparições">{{ moeda.aparicoes }} / 7 dias</td>
              <td role="cell" class="tabela-acao alinhar-direita">
                <button type="button" class="botao-icone carteira-abrir" data-pressao="sobreposto" :aria-label="`Abrir gráfico de ${moeda.ativo}`" @click="abrirMercado(moeda.simbolo)">
                  <UIcon name="i-lucide-chart-candlestick" aria-hidden="true" /><span>Gráfico</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="estado-vazio">
        <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-search-x" /></span>
        <h3>Nenhum ativo encontrado</h3>
        <p>Use outro termo ou selecione uma categoria diferente.</p>
        <button type="button" class="link-texto" @click="redefinir">Limpar filtros</button>
      </div>
      <div class="tabela-rodape">
        <span>Ranking da pesquisa · Volume acumulado × aparições ÷ 7</span>
        <NuxtLink to="/metodologia#universo" class="link-texto">Como a carteira foi selecionada <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.carteira-fonte { display: flex; flex-wrap: wrap; align-items: start; gap: .55rem .85rem; padding: .95rem var(--painel-espaco); color: var(--suave); font-size: .875rem; }
.carteira-fonte > .iconify { flex: none; margin-top: .18rem; color: var(--destaque); font-size: 1.1rem; }
.carteira-fonte p { flex: 1 1 22rem; }
.carteira-fonte strong { color: var(--texto); font-weight: 610; }
.carteira-fonte .texto-meta { padding-top: .12rem; }
.carteira-filtros { display: grid; grid-template-columns: minmax(12rem, 1.4fr) repeat(2, minmax(0, 1fr)); gap: .85rem; padding: .9rem var(--painel-espaco) 1rem; border-bottom: 1px solid var(--linha); }
.carteira-busca { position: relative; }
.carteira-busca .iconify { position: absolute; inset-inline-start: .75rem; top: 50%; transform: translateY(-50%); color: var(--apagado); pointer-events: none; }
.carteira-busca input { padding-inline-start: 2.2rem; }
.carteira-abrir span:not(.iconify) { display: none; }
.classificacao { display: inline-grid; place-items: center; min-width: 2rem; height: 1.5rem; padding-inline: .35rem; border: 1px solid var(--linha); border-radius: .375rem; color: var(--suave); font-family: var(--fonte-mono); font-size: .75rem; }
.classificacao.destaque { border-color: var(--destaque-linha); color: var(--destaque); background: var(--destaque-superficie); }
.volume-celula { display: inline-grid; justify-items: end; gap: .3rem; }
.volume-barra { display: block; width: 5rem; height: 3px; border-radius: 3px; background: rgb(255 255 255 / .06); }
.volume-barra i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, rgb(var(--destaque-rgb) / .35), var(--destaque)); }
.carteira-tabela tbody tr { cursor: default; }
@container (min-width: 42rem) and (max-width: 49rem) {
  .carteira-tabela { --tabela-espaco: .45rem; }
  .carteira-tabela td { font-size: .8125rem; }
}
.classificacao-em-linha { color: var(--apagado); font-family: var(--fonte-mono); font-size: .6875rem; }
.classificacao-em-linha.destaque { color: var(--destaque); }
@container (max-width: 42rem) {
  /* A linha inteira abre o gráfico: o botão cobre a linha, sem aparecer. */
  .carteira-tabela tbody tr { position: relative; min-height: 4rem; }
  .carteira-tabela td.tabela-acao { display: contents; }
  .carteira-abrir { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; border-radius: 0; }
  .carteira-abrir > * { display: none; }
  .carteira-abrir:hover:not(:disabled) { background: var(--realce); }
  .carteira-abrir:focus-visible { outline-offset: -2px; }
  .carteira-tabela td.celula-principal .ficha { margin-top: .2rem; }
}
@media (max-width: 42rem) {
  .carteira-filtros { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .carteira-filtros > :first-child { grid-column: 1 / -1; }
  .carteira-fonte .texto-meta { padding-inline-start: 1.85rem; }
}
@media (max-width: 22rem) {
  .carteira-filtros { grid-template-columns: minmax(0, 1fr); }
}
</style>
