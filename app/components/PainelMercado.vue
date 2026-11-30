<script setup lang="ts">
import { CARTEIRA } from '#shared/dados/carteira'
import type { Intervalo } from '#shared/types/lab'
import { formatarCompacto, formatarPercentual, formatarPreco, formatarDataHora, ROTULOS_STATUS } from '../utils/formatar'
const mercado = useMercado(), { estado } = useLab()
const experimentoSelecionado = useState<string>('experimento-selecionado', () => '')
const mostrarEma = ref(true), mostrarRsi = ref(false)
const intervalos: { value: Intervalo; label: string }[] = [{ value: '1h', label: '1h' }, { value: '4h', label: '4h' }, { value: '1d', label: '1D' }]
const moeda = computed(() => CARTEIRA.find(item => item.simbolo === mercado.simbolo.value)!)
const cotacao = computed(() => mercado.cotacoes.value[mercado.simbolo.value])
const graficoPronto = computed(() => mercado.candles.value.length > 0)
const execucoesGrafico = computed(() => estado.value?.execucoes.filter(linha => linha.execucao.simbolo === mercado.simbolo.value && (!experimentoSelecionado.value || linha.idExperimento === experimentoSelecionado.value)) ?? [])
const ordensGrafico = computed(() => estado.value?.ordens.filter(ordem => ordem.simbolo === mercado.simbolo.value && (!experimentoSelecionado.value || ordem.idExperimento === experimentoSelecionado.value)) ?? [])
const sinaisGrafico = computed(() => estado.value?.sinais.filter(sinal => sinal.simbolo === mercado.simbolo.value && (!experimentoSelecionado.value || sinal.idExperimento === experimentoSelecionado.value)) ?? [])
const situacoesPendentes = ['CRIADA', 'ENVIANDO', 'NEW', 'PARTIALLY_FILLED', 'INCERTA']
const marcadoresRecentes = computed(() => [
  ...execucoesGrafico.value.map(linha => ({ tipo: 'execucao' as const, id: linha.execucao.id, tempo: linha.execucao.tempo, rotulo: linha.execucao.lado === 'BUY' ? 'Compra executada' : 'Venda executada' })),
  ...ordensGrafico.value.filter(linha => situacoesPendentes.includes(linha.status)).map(linha => ({ tipo: 'ordem' as const, id: linha.id, tempo: Date.parse(linha.criadoEm), rotulo: 'Ordem pendente' })),
  ...sinaisGrafico.value.filter(linha => linha.decisao !== 'MANTER').map(linha => ({ tipo: 'sinal' as const, id: linha.id, tempo: linha.candleEm, rotulo: linha.decisao === 'BUY' ? 'Sinal de compra' : 'Sinal de venda' })),
].sort((a, b) => b.tempo - a.tempo).slice(0, 10))
const inspecionado = ref<{ tipo: 'execucao' | 'ordem' | 'sinal'; id: string } | null>(null)
const detalhe = computed(() => {
  const item = inspecionado.value
  if (!item) return null
  if (item.tipo === 'execucao') { const linha = execucoesGrafico.value.find(linha => linha.execucao.id === item.id); return linha ? { titulo: linha.execucao.lado === 'BUY' ? 'Compra executada' : 'Venda executada', tempo: linha.execucao.tempo, preco: Number(linha.execucao.preco), quantidade: Number(linha.execucao.quantidade), idExperimento: linha.idExperimento, motivo: linha.motivo, situacao: 'Confirmada na Binance Demo', taxa: `${linha.execucao.comissao} ${linha.execucao.ativoComissao}` } : null }
  if (item.tipo === 'ordem') { const linha = ordensGrafico.value.find(linha => linha.id === item.id); return linha ? { titulo: linha.lado === 'BUY' ? 'Ordem de compra' : 'Ordem de venda', tempo: new Date(linha.criadoEm).getTime(), preco: Number(linha.quantidadeExecutada) ? Number(linha.valorExecutado) / Number(linha.quantidadeExecutada) : 0, quantidade: Number(linha.quantidadeExecutada), idExperimento: linha.idExperimento, motivo: linha.ultimoErro ?? linha.motivo, situacao: ROTULOS_STATUS[linha.status] ?? linha.status, taxa: 'Aguardando confirmação dos negócios' } : null }
  const linha = sinaisGrafico.value.find(linha => linha.id === item.id); return linha ? { titulo: linha.decisao === 'BUY' ? 'Sinal de compra' : 'Sinal de venda', tempo: linha.candleEm, preco: 0, quantidade: 0, idExperimento: linha.idExperimento, motivo: linha.motivo, situacao: 'Sinal calculado em vela fechada', taxa: 'Conforme execução da ordem' } : null
})
const conteudoDetalhe = useFocoDialogo(() => Boolean(detalhe.value))
function inspecionar(tipo: 'execucao' | 'ordem' | 'sinal', id: string) { inspecionado.value = { tipo, id } }
const posicaoSelecionada = computed(() => estado.value?.posicoes.find(posicao => posicao.simbolo === mercado.simbolo.value && posicao.idExperimento === experimentoSelecionado.value))
const precoMedio = computed(() => posicaoSelecionada.value && Number(posicaoSelecionada.value.quantidade) > 0 ? Number(posicaoSelecionada.value.custoBase) / Number(posicaoSelecionada.value.quantidade) : 0)
const opcoesSimbolo = CARTEIRA.map(item => ({ label: `${item.ativo} / USDT`, value: item.simbolo }))
const opcoesExperimento = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(estado.value?.experimentos ?? []).map(linha => ({ label: linha.experimento.nome, value: linha.experimento.id }))])
// Flash curto de verde ou vermelho a cada mudança de preço; a chave reinicia a animação.
const passo = ref<{ direcao: 'alta' | 'baixa'; chave: number } | null>(null)
watch(() => cotacao.value?.preco, (proximo, anterior) => {
  if (proximo === undefined || anterior === undefined || proximo === anterior) return
  passo.value = { direcao: proximo > anterior ? 'alta' : 'baixa', chave: (passo.value?.chave ?? 0) + 1 }
})
watch(() => mercado.simbolo.value, () => { passo.value = null })
// Silhueta de candles para o carregamento do gráfico.
const esqueleto = Array.from({ length: 42 }, (_, indice) => {
  const onda = Math.sin(indice / 4.2) * 18 + Math.sin(indice / 1.7) * 7
  // Arredondado: Math.sin pode variar na última casa entre servidor e navegador (hidratação).
  return { topo: Math.round((38 - onda) * 10) / 10, altura: 10 + ((indice * 37) % 17) }
})
</script>
<template>
  <section id="grafico" class="painel mercado-painel" aria-label="Gráfico de mercado">
    <div class="mercado-cabecalho">
      <div class="mercado-identificacao">
        <AvatarMoeda :ativo="moeda.ativo" />
        <div class="mercado-par">
          <SeletorApp :model-value="mercado.simbolo.value" :opcoes="opcoesSimbolo" rotulo-aria="Selecionar criptomoeda" class="mercado-seletor-simbolo" @update:model-value="mercado.selecionar($event)" />
          <small>{{ moeda.nome }} · Binance Spot</small>
        </div>
      </div>
      <div class="mercado-cotacao">
        <div class="mercado-preco">
          <span :key="passo?.chave ?? 0" class="preco-valor" :class="passo ? `variacao-${passo.direcao}` : ''">{{ cotacao ? formatarPreco(cotacao.preco) : '—' }}</span>
          <small>USDT</small>
        </div>
        <span v-if="cotacao" class="cotacao-variacao">
          <span class="ficha" :class="cotacao.variacaoPct >= 0 ? 'positivo' : 'negativo'">
            <UIcon :name="cotacao.variacaoPct >= 0 ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />{{ formatarPercentual(cotacao.variacaoPct) }}
          </span>
          <span class="texto-meta">em 24h</span>
        </span>
        <span v-else class="texto-meta">{{ mercado.situacao.value === 'aoVivo' ? 'Cotação indisponível' : 'Aguardando cotação' }}</span>
      </div>
    </div>
    <dl class="mercado-estatisticas">
      <div><dt>Máxima 24h</dt><dd>{{ cotacao ? formatarPreco(cotacao.maxima) : '—' }}</dd></div>
      <div><dt>Mínima 24h</dt><dd>{{ cotacao ? formatarPreco(cotacao.minima) : '—' }}</dd></div>
      <div><dt>Volume 24h</dt><dd>{{ cotacao ? formatarCompacto(cotacao.volumeCotacao) : '—' }} <span class="unidade">USDT</span></dd></div>
    </dl>
    <div class="grafico-barra-ferramentas">
      <div class="grafico-grupos-controle">
        <ControleSegmentos
          :model-value="mercado.intervalo.value"
          :opcoes="intervalos"
          rotulo="Intervalo do gráfico"
          @update:model-value="mercado.selecionar(mercado.simbolo.value, $event)"
        />
        <div class="indicador-controles" role="group" aria-label="Indicadores do gráfico">
          <button type="button" class="indicador-alternar" :aria-pressed="mostrarEma" @click="mostrarEma = !mostrarEma">EMA 9 / 21</button>
          <button type="button" class="indicador-alternar" :aria-pressed="mostrarRsi" @click="mostrarRsi = !mostrarRsi">RSI 14</button>
        </div>
      </div>
      <SeletorApp v-model="experimentoSelecionado" :opcoes="opcoesExperimento" rotulo-aria="Filtrar marcações por experimento" class="grafico-seletor-experimento" />
    </div>
    <div v-if="graficoPronto && mercado.erro.value" class="aviso aviso-erro m-4" role="status">
      <UIcon name="i-lucide-wifi-off" aria-hidden="true" />
      <span class="aviso-mensagem">{{ mercado.erro.value }}</span>
      <button type="button" class="link-texto" @click="mercado.historico">Recarregar</button>
    </div>
    <ClientOnly v-if="graficoPronto">
      <GraficoMercado :execucoes="execucoesGrafico" :ordens="ordensGrafico" :sinais="sinaisGrafico" :mostrar-ema="mostrarEma" :mostrar-rsi="mostrarRsi" :preco-medio="precoMedio" @inspecionar="inspecionar" />
      <template #fallback><div class="mercado-grafico grid place-items-center suave text-sm">Preparando gráfico…</div></template>
    </ClientOnly>
    <div v-else class="mercado-grafico grafico-espaco" :aria-busy="mercado.carregando.value">
      <template v-if="mercado.carregando.value">
        <div class="grafico-esqueleto" aria-hidden="true">
          <i v-for="(barra, indice) in esqueleto" :key="indice" class="esqueleto" :style="{ top: `${barra.topo}%`, height: `${barra.altura}%` }" />
        </div>
        <p role="status" class="grafico-esqueleto-rotulo">Carregando histórico de velas…</p>
      </template>
      <div v-else class="grid justify-items-center gap-2">
        <UIcon name="i-lucide-wifi-off" class="text-xl" aria-hidden="true" />
        <p role="status" class="text-sm">{{ mercado.erro.value }}</p>
        <button type="button" class="link-texto" @click="mercado.historico">Recarregar gráfico</button>
      </div>
    </div>
    <div class="grafico-rodape">
      <div class="grafico-legenda">
        <span class="positivo"><UIcon name="i-lucide-triangle" aria-hidden="true" />Compra</span>
        <span class="negativo"><UIcon name="i-lucide-triangle" class="rotate-180" aria-hidden="true" />Venda</span>
        <span class="alerta"><UIcon name="i-lucide-diamond" aria-hidden="true" />Pendente</span>
        <span v-if="mostrarEma" class="ema-rapida"><i aria-hidden="true" />EMA 9</span>
        <span v-if="mostrarEma" class="ema-lenta"><i aria-hidden="true" />EMA 21</span>
        <span v-if="mostrarRsi" class="ema-lenta"><i aria-hidden="true" />RSI 14</span>
      </div>
      <span>Velas UTC · Horários de Cuiabá</span>
    </div>
    <details v-if="marcadoresRecentes.length" class="grafico-marcadores">
      <summary>Marcações recentes</summary>
      <ul>
        <li v-for="marcador in marcadoresRecentes" :key="`${marcador.tipo}-${marcador.id}`">
          <button type="button" class="link-texto" @click="inspecionar(marcador.tipo, marcador.id)">{{ marcador.rotulo }}</button>
          <span class="texto-meta">{{ formatarDataHora(marcador.tempo) }}</span>
        </li>
      </ul>
    </details>
  </section>
  <UModal :open="Boolean(detalhe)" :title="detalhe?.titulo" :description="detalhe?.motivo" :content="conteudoDetalhe" @update:open="!$event && (inspecionado = null)">
    <template #body>
      <template v-if="detalhe">
        <dl class="detalhe-lista">
          <div class="detalhe-linha"><dt>Experimento</dt><dd>{{ estado?.experimentos.find(linha => linha.experimento.id === detalhe?.idExperimento)?.experimento.nome ?? '—' }}</dd></div>
          <div class="detalhe-linha"><dt>Horário</dt><dd>{{ formatarDataHora(detalhe.tempo) }}</dd></div>
          <div class="detalhe-linha"><dt>Preço confirmado</dt><dd>{{ detalhe.preco ? formatarPreco(detalhe.preco) + ' USDT' : '—' }}</dd></div>
          <div class="detalhe-linha"><dt>Quantidade executada</dt><dd>{{ detalhe.quantidade ? formatarPreco(detalhe.quantidade) : '—' }}</dd></div>
          <div class="detalhe-linha"><dt>Taxa</dt><dd>{{ detalhe.taxa }}</dd></div>
        </dl>
        <p class="ajuda mt-3">{{ detalhe.situacao }}</p>
      </template>
    </template>
  </UModal>
</template>
<style scoped>
.mercado-painel { container-type: inline-size; }
.mercado-cabecalho { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: .75rem 1.25rem; padding: 1.1rem var(--painel-espaco) 1rem; }
.mercado-identificacao { display: flex; align-items: center; gap: .75rem; min-width: 0; }
.mercado-par { min-width: 0; }
.mercado-par small { display: block; margin-top: .3rem; padding-inline-start: .1rem; color: var(--apagado); font-size: .75rem; }
.mercado-par :deep(.mercado-seletor-simbolo) { width: auto; max-width: 100%; min-height: 2.5rem; padding-block: .3rem; font-size: 1rem; font-weight: 600; letter-spacing: -.01em; }
.mercado-cotacao { display: grid; justify-items: end; gap: .35rem; }
.mercado-preco { display: flex; align-items: baseline; gap: .4rem; font-size: 2rem; font-weight: 560; letter-spacing: -.045em; line-height: 1.1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.mercado-preco small { color: var(--apagado); font-size: .6875rem; letter-spacing: .06em; font-weight: 560; }
.preco-valor { border-radius: .375rem; }
.preco-valor.variacao-alta { animation: variacao-alta .9s ease-out; }
.preco-valor.variacao-baixa { animation: variacao-baixa .9s ease-out; }
@keyframes variacao-alta { from { color: var(--verde); text-shadow: 0 0 18px rgb(120 218 176 / .55); } to { color: var(--texto); text-shadow: none; } }
@keyframes variacao-baixa { from { color: var(--vermelho); text-shadow: 0 0 18px rgb(255 154 166 / .5); } to { color: var(--texto); text-shadow: none; } }
.cotacao-variacao { display: flex; align-items: center; gap: .45rem; }
.cotacao-variacao .ficha .iconify { font-size: .8125rem; }
.mercado-estatisticas { display: flex; flex-wrap: wrap; gap: .5rem 0; padding: 0 var(--painel-espaco) 1.1rem; }
.mercado-estatisticas > div { padding-inline: 1.25rem; border-inline-start: 1px solid var(--linha-suave); }
.mercado-estatisticas > div:first-child { padding-inline-start: 0; border: 0; }
.mercado-estatisticas dt { color: var(--apagado); font-size: .6875rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
.mercado-estatisticas dd { margin-top: .25rem; font-family: var(--fonte-mono); font-size: .875rem; font-variant-numeric: tabular-nums; }
.mercado-estatisticas .unidade { color: var(--apagado); font-family: var(--fonte-sans); font-size: .6875rem; letter-spacing: .04em; }
.grafico-barra-ferramentas { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem .95rem; padding: .65rem var(--painel-espaco); border-block: 1px solid var(--linha); background: rgb(255 255 255 / .012); }
.grafico-grupos-controle, .indicador-controles { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; }
.grafico-grupos-controle { gap: .5rem .75rem; }
.grafico-barra-ferramentas :deep(.grafico-seletor-experimento) { width: auto; max-width: min(100%, 15rem); min-height: 2.5rem; font-size: .8125rem; }
.indicador-alternar { min-height: 2.75rem; padding: .45rem .7rem; border: 1px solid transparent; border-radius: var(--raio-controle); color: var(--suave); font-size: .8125rem; font-weight: 560; transition: background-color .16s, color .16s, border-color .16s; }
.indicador-alternar:hover { color: var(--texto); background: var(--realce); }
.indicador-alternar[aria-pressed=true] { color: var(--destaque); border-color: var(--destaque-linha); background: var(--destaque-superficie); }
.grafico-espaco { position: relative; display: grid; place-items: center; padding: 1rem; color: var(--suave); text-align: center; }
.grafico-esqueleto { position: absolute; inset: 1.5rem 5.5rem 2.5rem 1.25rem; display: grid; grid-template-columns: repeat(42, minmax(0, 1fr)); gap: 3px; opacity: .8; }
.grafico-esqueleto i { position: relative; display: block; width: 62%; justify-self: center; border-radius: 2px; }
.grafico-esqueleto-rotulo { position: relative; padding: .4rem .8rem; border: 1px solid var(--linha); border-radius: 999px; background: var(--painel); color: var(--suave); font-size: .8125rem; }
.grafico-rodape { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem .9rem; padding: .5rem var(--painel-espaco) .9rem; color: var(--apagado); font-size: .75rem; }
.grafico-legenda { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .85rem; }
.grafico-legenda span { display: inline-flex; align-items: center; gap: .3rem; }
.grafico-legenda i { width: .8rem; height: 2px; border-radius: 2px; background: currentColor; }
.ema-rapida { color: var(--ema-rapida); }
.ema-lenta { color: var(--ema-lenta); }
.grafico-marcadores { padding: 0 var(--painel-espaco); border-top: 1px solid var(--linha-suave); }
.grafico-marcadores summary { padding: .75rem 0; color: var(--suave); font-size: .875rem; cursor: pointer; }
.grafico-marcadores li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 .65rem; border-top: 1px solid var(--linha-suave); }
/* Celular: cabeçalho em duas linhas (par / preço), estatísticas em três colunas iguais e a barra
   do gráfico numa linha só, com o filtro de experimento embaixo ocupando a largura. */
@container (max-width: 30rem) {
  .mercado-cabecalho { display: grid; gap: .85rem; padding-bottom: .85rem; }
  .mercado-identificacao { gap: .65rem; }
  .mercado-cotacao { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .35rem .75rem; }
  .mercado-preco { font-size: 1.75rem; }
  .mercado-estatisticas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
  .mercado-estatisticas > div, .mercado-estatisticas > div:first-child { min-width: 0; padding: 0; border: 0; }
  .mercado-estatisticas dt { font-size: .6875rem; letter-spacing: .05em; }
  .mercado-estatisticas dd { font-size: .8125rem; overflow-wrap: anywhere; }
  .grafico-barra-ferramentas { gap: .5rem; padding-block: .6rem; }
  .grafico-grupos-controle { flex-wrap: nowrap; justify-content: space-between; width: 100%; gap: .4rem; }
  .grafico-grupos-controle, .indicador-controles { flex-wrap: nowrap; }
  .indicador-alternar { min-height: 2.5rem; padding-inline: .6rem; white-space: nowrap; }
  .grafico-barra-ferramentas :deep(.controle-segmentos button) { padding-inline: .6rem; }
  .grafico-barra-ferramentas :deep(.grafico-seletor-experimento) { width: 100%; max-width: 100%; }
  .grafico-rodape { gap: .35rem .75rem; padding-bottom: .75rem; }
  .grafico-legenda { gap: .25rem .7rem; }
}
@container (max-width: 22rem) {
  .mercado-preco { font-size: 1.5rem; }
  .indicador-alternar, .grafico-barra-ferramentas :deep(.controle-segmentos button) { padding-inline: .45rem; }
}
/* Toque: alvos de 44px também na barra compacta do celular (depois das regras de contêiner). */
@media (pointer: coarse) {
  .indicador-alternar { min-height: 2.75rem; }
}
</style>
