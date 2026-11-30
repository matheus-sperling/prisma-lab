<script setup lang="ts">
import { CARTEIRA } from '#shared/dados/carteira'
import { formatarCompacto, formatarDataHora, formatarDinheiro, formatarPercentual, formatarPreco } from '../utils/formatar'

const { estado, podeGerenciar, erro } = useLab()
const mercado = useMercado()
const ativo = computed(() => estado.value?.experimentos.filter(linha => linha.experimento.status !== 'encerrado') ?? [])
const saldos = computed(() => estado.value?.posicoes.filter(posicao => ativo.value.some(linha => linha.experimento.id === posicao.idExperimento)) ?? [])
const patrimonio = computed(() => saldos.value.reduce((soma, p) => soma + Number(p.caixa) + Number(p.quantidade) * (mercado.cotacoes.value[p.simbolo]?.preco ?? Number(p.precoMarcacao)), 0))
const orcamento = computed(() => ativo.value.reduce((soma, linha) => soma + Number(linha.experimento.orcamento), 0))
const resultado = computed(() => patrimonio.value - orcamento.value)
const posicoesAbertas = computed(() => saldos.value.filter(p => Number(p.quantidade) > 0).length)
const concluidos = computed(() => estado.value?.backtests.filter(teste => teste.status === 'concluido') ?? [])
const nomeExperimento = (id: string) => estado.value?.experimentos.find(linha => linha.experimento.id === id)?.experimento.nome ?? 'Experimento'
const listaAcompanhamento = computed(() => CARTEIRA.slice(0, 6).map(moeda => ({ ...moeda, cotacao: mercado.cotacoes.value[moeda.simbolo] })))
const maiorVolume = computed(() => Math.max(1, ...listaAcompanhamento.value.map(moeda => moeda.cotacao?.volumeCotacao ?? 0)))
const dinheiroComSinal = (valor: number) => `${valor > 0 ? '+' : ''}${formatarDinheiro(valor)}`
async function abrirMercado(simbolo: string) {
  mercado.selecionar(simbolo)
  await navigateTo('/mercado')
}
</script>

<template>
  <TituloPagina titulo="Visão geral" descricao="Acompanhe o capital em teste, as cotações e as últimas operações do laboratório.">
    <UButton v-if="podeGerenciar" :to="{ path: '/operacoes', query: { novo: '1' } }" icon="i-lucide-plus">Novo experimento demo</UButton>
  </TituloPagina>
  <div class="pagina-pilha">
    <dl class="metricas-grade" data-inclinacao aria-label="Resumo do laboratório">
      <div class="metrica-cartao">
        <dt class="metrica-topo"><UIcon name="i-lucide-wallet" aria-hidden="true" /> Patrimônio em teste</dt>
        <dd class="metrica-valor"><ContadorAnimado v-if="estado" :valor="patrimonio" :formatador="formatarDinheiro" /><template v-else>—</template><small>USDT</small></dd>
        <dd class="metrica-rodape">{{ estado ? `${ativo.length} ${ativo.length === 1 ? 'experimento aberto' : 'experimentos abertos'}` : 'Capital dos experimentos demo' }}</dd>
      </div>
      <div class="metrica-cartao">
        <dt class="metrica-topo"><UIcon name="i-lucide-trending-up" aria-hidden="true" /> Resultado demo</dt>
        <dd class="metrica-valor" :class="{ positivo: estado && resultado > 0, negativo: estado && resultado < 0 }">
          <ContadorAnimado v-if="estado" :valor="resultado" :formatador="dinheiroComSinal" /><template v-else>—</template><small>USDT</small>
        </dd>
        <dd class="metrica-rodape">
          <template v-if="orcamento">
            <span class="ficha" :class="{ positivo: resultado > 0, negativo: resultado < 0 }">{{ formatarPercentual(resultado / orcamento * 100) }}</span> sobre o capital inicial
          </template>
          <template v-else>Patrimônio menos capital inicial</template>
        </dd>
      </div>
      <div class="metrica-cartao">
        <dt class="metrica-topo"><UIcon name="i-lucide-chart-no-axes-combined" aria-hidden="true" /> Posições abertas</dt>
        <dd class="metrica-valor"><ContadorAnimado v-if="estado" :valor="posicoesAbertas" /><template v-else>—</template></dd>
        <dd class="metrica-rodape">Carteira de 40 pares Spot / USDT</dd>
      </div>
      <div class="metrica-cartao">
        <dt class="metrica-topo"><UIcon name="i-lucide-flask-conical" aria-hidden="true" /> Testes concluídos</dt>
        <dd class="metrica-valor"><ContadorAnimado v-if="estado" :valor="concluidos.length" /><template v-else>—</template></dd>
        <dd class="metrica-rodape">{{ estado?.backtests.some(teste => teste.status === 'executando') ? 'Há um teste em processamento' : 'Testes históricos finalizados' }}</dd>
      </div>
    </dl>
    <div class="grafico-disposicao">
      <PainelMercado />
      <PainelOrdem class="visao-geral-ordem" />
    </div>
    <section class="painel">
      <div class="painel-cabecalho">
        <h2>Últimas ordens demo</h2>
        <NuxtLink to="/operacoes#historico" class="link-texto">Ver histórico <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
      </div>
      <TabelaOrdens :limite="5" />
    </section>
    <div class="grade-inferior">
      <section class="painel">
        <div class="painel-cabecalho">
          <div>
            <h2>Carteira de pesquisa</h2>
            <p>Primeiros ativos da seleção por liquidez e frequência.</p>
          </div>
          <NuxtLink to="/carteira" class="link-texto">Ver os 40 ativos <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
        </div>
        <div class="tabela-envoltorio">
          <table class="tabela-dados tabela-responsiva" role="table" aria-label="Resumo da carteira de pesquisa" data-linhas="simples">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Ativo</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Preço (USDT)</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Variação 24h</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Volume 24h</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="moeda in listaAcompanhamento" :key="moeda.simbolo" role="row">
                <td role="cell" class="tabela-identidade">
                  <button type="button" class="tabela-moeda botao-ativo" @click="abrirMercado(moeda.simbolo)">
                    <AvatarMoeda :ativo="moeda.ativo" pequeno />
                    <span class="tabela-nome"><strong>{{ moeda.nome }}</strong><small>{{ moeda.ativo }} / USDT</small></span>
                    <span class="sr-only">Abrir gráfico</span>
                  </button>
                </td>
                <td role="cell" class="alinhar-direita celula-principal" data-rotulo="Preço (USDT)">
                  {{ moeda.cotacao ? formatarPreco(moeda.cotacao.preco) : '—' }}
                  <span class="so-celular" :class="{ positivo: moeda.cotacao && moeda.cotacao.variacaoPct > 0, negativo: moeda.cotacao && moeda.cotacao.variacaoPct < 0 }">{{ formatarPercentual(moeda.cotacao?.variacaoPct) }}</span>
                </td>
                <td role="cell" class="alinhar-direita celula-desktop" :class="{ positivo: moeda.cotacao && moeda.cotacao.variacaoPct > 0, negativo: moeda.cotacao && moeda.cotacao.variacaoPct < 0 }" data-rotulo="Variação 24h">{{ formatarPercentual(moeda.cotacao?.variacaoPct) }}</td>
                <td role="cell" class="alinhar-direita suave celula-desktop" data-rotulo="Volume 24h">
                  <span class="volume-celula">
                    {{ moeda.cotacao ? formatarCompacto(moeda.cotacao.volumeCotacao) : '—' }}
                    <span class="volume-barra" aria-hidden="true"><i :style="{ width: `${moeda.cotacao ? Math.max(4, moeda.cotacao.volumeCotacao / maiorVolume * 100) : 0}%` }" /></span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="tabela-rodape"><span>Fonte das cotações · Binance Spot</span></div>
      </section>
      <section class="painel">
        <div class="painel-cabecalho">
          <div><h2>Sinais recentes</h2><p>Decisões calculadas no fechamento das velas.</p></div>
        </div>
        <div v-if="!estado && erro" class="linha-carregando" role="status">Sinais indisponíveis.</div>
        <EsqueletoCarregamento v-else-if="!estado" variante="lista" :quantidade="4" rotulo="Carregando sinais…" />
        <ul v-else-if="estado.sinais.length" class="atividade-lista">
          <li v-for="sinal in estado.sinais.slice(0, 6)" :key="sinal.id" class="atividade-item">
            <SeloStatus :situacao="sinal.decisao" />
            <div>
              <strong>{{ sinal.simbolo.replace('USDT', ' / USDT') }}</strong>
              <p class="ajuda">{{ sinal.motivo }}</p>
              <div class="texto-meta mt-1">{{ nomeExperimento(sinal.idExperimento) }} · {{ formatarDataHora(sinal.criadoEm) }}</div>
            </div>
          </li>
        </ul>
        <div v-else class="estado-vazio">
          <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-radio" /></span>
          <h3>Nenhum sinal registrado</h3>
          <p>Os sinais e seus motivos aparecem quando um experimento começa a avaliar as regras da estratégia.</p>
          <NuxtLink to="/estrategias" class="link-texto">Explorar estratégias <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
        </div>
        <div v-if="estado" class="tabela-rodape">
          <span>{{ estado?.configuracoes.envioHabilitado ? 'Envio demo habilitado' : 'Envio demo suspenso' }}</span>
          <span>{{ estado?.configuracoes.trabalhadorEm ? formatarDataHora(estado.configuracoes.trabalhadorEm) : 'Sem processamento recente' }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.botao-ativo { min-height: 2.75rem; }
/* No celular o boleto fica só no Mercado, para a visão geral não virar um rolo. */
@media (max-width: 48rem) { .visao-geral-ordem { display: none; } }
.botao-ativo:hover strong { color: var(--destaque); }
/* Sinais como linha do tempo: um trilho vertical ligando os eventos. */
.atividade-lista { position: relative; padding: .5rem var(--painel-espaco); }
.atividade-lista::before { position: absolute; inset: 1.4rem auto 1.4rem calc(var(--painel-espaco) + 2.1rem); width: 1px; content: ''; background: linear-gradient(var(--linha), var(--linha-suave)); }
.atividade-item { position: relative; display: flex; align-items: start; gap: .75rem; padding: .8rem 0; overflow-wrap: anywhere; }
.atividade-item .selo-status { flex: none; min-width: 4.25rem; justify-content: center; margin-top: .05rem; background: var(--painel); }
.atividade-item strong { font-size: .875rem; font-weight: 560; }
.volume-celula { display: inline-grid; justify-items: end; gap: .3rem; }
.volume-barra { display: block; width: 4.5rem; height: 3px; border-radius: 3px; background: rgb(255 255 255 / .06); }
.volume-barra i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, rgb(var(--destaque-rgb) / .35), var(--destaque)); }
</style>
