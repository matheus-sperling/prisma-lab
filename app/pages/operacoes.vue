<script setup lang="ts">
import type { LinhaExperimento } from '#shared/types/api'
import { formatarDataHora, formatarDinheiro, formatarPercentual, formatarPreco } from '../utils/formatar'

const { estado, podeGerenciar, api, atualizar, erro } = useLab()
const mercado = useMercado()
const toast = useToast()
const rota = useRoute()
const roteador = useRouter()
// Modo "Novo experimento demo": a página troca de conteúdo, como em Estratégias. A Visão geral
// abre direto nele com ?novo=1.
const criando = ref(rota.query.novo === '1')
const nome = ref('')
const versao = ref('')
const orcamento = ref(1000)
const ocupado = ref(false)
const filtro = ref('')
const opcoesEstrategia = computed(() => estado.value?.estrategias.length
  ? estado.value.estrategias.map(linha => ({ label: `${linha.nome} · ${linha.definicao.intervalo} · v${linha.versaoAtual}`, value: linha.idVersao }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const opcoesFiltro = computed(() => [{ label: 'Todos os experimentos', value: '' }, ...(estado.value?.experimentos ?? []).map(linha => ({ label: linha.experimento.nome, value: linha.experimento.id }))])
const campoCriar = useTemplateRef<HTMLInputElement>('campoCriar')
// Só encerrar pede confirmação: vende as posições e não tem volta. Pausar e retomar acontecem na
// hora e podem ser desfeitos pelo aviso.
const encerrando = ref<LinhaExperimento | null>(null)
// Experimento com uma ação de pausar/retomar em andamento.
const pendente = ref('')

watchEffect(() => {
  if (!versao.value && estado.value?.estrategias.length) versao.value = estado.value.estrategias[0]!.idVersao
})

const posicoesPrecificadas = computed(() => estado.value?.posicoes.map(linha => {
  const quantidade = Number(linha.quantidade)
  const valor = quantidade * (mercado.cotacoes.value[linha.simbolo]?.preco ?? Number(linha.precoMarcacao))
  return { ...linha, quantidade, valor, resultado: valor - Number(linha.custoBase) }
}) ?? [])
const posicoes = computed(() => posicoesPrecificadas.value.filter(linha => linha.quantidade > 0 && (!filtro.value || linha.idExperimento === filtro.value)))
const execucoes = computed(() => {
  const registros = estado.value?.experimentos ?? []
  const resumos = new Map(registros.map(linha => [linha.experimento.id, { patrimonio: 0, abertas: 0 }]))
  for (const posicao of posicoesPrecificadas.value) {
    const metricas = resumos.get(posicao.idExperimento)
    if (!metricas) continue
    metricas.patrimonio += Number(posicao.caixa) + posicao.valor
    if (posicao.quantidade > 0) metricas.abertas++
  }
  return registros.map(linha => {
    const { patrimonio, abertas } = resumos.get(linha.experimento.id)!
    const capital = Number(linha.experimento.orcamento)
    return { ...linha, patrimonio, abertas, retornoPct: capital ? (patrimonio - capital) / capital * 100 : null }
  })
})
const quantidadeAtivos = computed(() => execucoes.value.filter(linha => linha.experimento.status !== 'encerrado').length)
// O que impede iniciar o experimento agora, com o caminho para resolver. Nulo quando pode iniciar.
const criacaoBloqueada = computed<{ mensagem: string; destino?: string; rotuloLink?: string } | null>(() => {
  const configuracoes = estado.value?.configuracoes
  if (!estado.value || !configuracoes) return null
  if (!estado.value.estrategias.length || !versao.value) return { mensagem: 'Crie uma estratégia antes de iniciar um experimento.', destino: '/estrategias', rotuloLink: 'Criar uma estratégia' }
  if (!configuracoes.credenciaisProntas) return { mensagem: 'Conecte a conta Binance Demo para reservar capital.', destino: '/configuracoes#conexao', rotuloLink: 'Configurar conexão' }
  if (!configuracoes.ambientePermiteEnvio) return { mensagem: 'Este ambiente ainda não permite envios demo.', destino: '/configuracoes#execucao', rotuloLink: 'Abrir controle de execução' }
  if (quantidadeAtivos.value >= 5) return { mensagem: 'O limite de cinco experimentos abertos foi atingido. Encerre um para iniciar outro.' }
  return null
})
const dicaCriacao = computed(() => estado.value?.configuracoes.envioHabilitado
  ? 'O capital fica reservado assim que o experimento começa.'
  : 'O experimento começa agora, mas só envia ordens quando o controle geral de execução for habilitado.')
const nomeExperimento = (id: string) => estado.value?.experimentos.find(linha => linha.experimento.id === id)?.experimento.nome ?? 'Experimento'

async function abrirCriacao() {
  await trocarVisao(() => { criando.value = true })
  campoCriar.value?.focus()
}

function fecharCriacao() {
  return trocarVisao(async () => {
    criando.value = false
    // Recarregar a página não reabre o formulário.
    if (rota.query.novo) await roteador.replace({ query: { ...rota.query, novo: undefined } })
  })
}

async function criar() {
  ocupado.value = true
  try {
    const definicao = estado.value?.estrategias.find(linha => linha.idVersao === versao.value)
    await api('experimentos', {
      nome: nome.value.trim() || `${definicao?.nome ?? 'Experimento'} · ${definicao?.definicao.intervalo ?? '1h'}`,
      idVersaoEstrategia: versao.value,
      orcamento: orcamento.value,
    })
    await atualizar()
    await fecharCriacao()
    toast.add({ title: 'Experimento demo criado', description: 'O orçamento foi reservado separadamente das outras estratégias.', color: 'success' })
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { ocupado.value = false }
}

async function definirEntradas(linha: LinhaExperimento, acao: 'pausar' | 'retomar', desfazivel = true) {
  pendente.value = linha.experimento.id
  try {
    await api(`experimentos/${linha.experimento.id}/acao`, { acao })
    await atualizar()
    toast.add({
      title: acao === 'pausar' ? 'Entradas pausadas' : 'Entradas retomadas',
      description: acao === 'pausar'
        ? `${linha.experimento.nome}: as saídas pelas regras continuam valendo para as posições abertas.`
        : `${linha.experimento.nome} volta a avaliar compras no próximo fechamento de vela.`,
      color: 'success',
      ...(desfazivel && {
        duration: 8000,
        actions: [{ label: 'Desfazer', color: 'neutral' as const, variant: 'outline' as const, onClick: () => { void definirEntradas(linha, acao === 'pausar' ? 'retomar' : 'pausar', false) } }],
      }),
    })
  } catch { /* O useLab já mostra o erro; o botão continua disponível para tentar de novo. */ }
  finally { pendente.value = '' }
}

async function fechar() {
  if (!encerrando.value) return
  ocupado.value = true
  try {
    await api(`experimentos/${encerrando.value.experimento.id}/acao`, { acao: 'encerrar' })
    encerrando.value = null
    await atualizar()
  } catch { /* O diálogo continua aberto para tentar de novo. */ }
  finally { ocupado.value = false }
}
</script>

<template>
  <TituloPagina
    :titulo="criando && podeGerenciar ? 'Novo experimento demo' : 'Operações demo'"
    :descricao="criando && podeGerenciar ? 'Escolha a estratégia e o orçamento. O capital fica reservado só para este experimento.' : 'Acompanhe seus experimentos com saldo virtual, posições e histórico de ordens.'"
  >
    <UButton v-if="podeGerenciar && !criando" icon="i-lucide-plus" @click="abrirCriacao">Novo experimento demo</UButton>
    <UButton v-else-if="podeGerenciar" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="ocupado" @click="fecharCriacao">Voltar</UButton>
  </TituloPagina>
  <div class="pagina-pilha">
    <div v-if="estado && !estado.configuracoes.credenciaisProntas" class="aviso">
      <UIcon name="i-lucide-unplug" aria-hidden="true" />
      <span class="aviso-mensagem">A conta Binance Demo precisa estar conectada para enviar ordens.</span>
      <NuxtLink v-if="podeGerenciar" to="/configuracoes#conexao" class="link-texto">Configurar conexão <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-if="estado?.configuracoes.erroTrabalhador" class="aviso aviso-erro" role="status">
      <UIcon name="i-lucide-triangle-alert" aria-hidden="true" />
      <span class="aviso-mensagem">{{ estado.configuracoes.erroTrabalhador }}</span>
    </div>
    <section v-if="criando && podeGerenciar" id="novo-experimento" class="painel">
      <div class="painel-cabecalho"><h2>Orçamento e estratégia</h2></div>
      <form class="painel-corpo" @submit.prevent="criar">
        <div class="formulario-grade">
          <div class="formulario-grupo">
            <label for="demo-nome">Nome do experimento <span class="texto-meta">(opcional)</span></label>
            <input id="demo-nome" ref="campoCriar" v-model="nome" placeholder="RSI 1h · novembro" minlength="3" maxlength="90" aria-describedby="nome-ajuda" />
            <small id="nome-ajuda">De 3 a 90 caracteres. Em branco, usa o nome da estratégia e o intervalo.</small>
          </div>
          <div class="formulario-grupo">
            <label for="demo-estrategia">Estratégia e versão</label>
            <SeletorApp id="demo-estrategia" v-model="versao" :opcoes="opcoesEstrategia" :desabilitado="!estado?.estrategias.length" obrigatorio />
          </div>
          <div class="formulario-grupo">
            <label for="demo-orcamento">Orçamento total (USDT)</label>
            <input id="demo-orcamento" v-model.number="orcamento" type="number" min="200" max="100000000" step="any" required aria-describedby="orcamento-ajuda" />
            <small id="orcamento-ajuda">Mínimo de 200 USDT. O valor sai do saldo disponível da conta Demo e pertence só a este experimento.</small>
          </div>
          <div class="previa-alocacao">
            <div><span>Reserva por ativo</span><strong>{{ formatarDinheiro(Number(orcamento) / 40) }} <small>USDT</small></strong></div>
            <p>40 partes iguais · Sem alavancagem</p>
          </div>
        </div>
        <div class="secao-acoes">
          <div class="ajuda situacao-criacao" role="status">
            <p>{{ criacaoBloqueada?.mensagem ?? dicaCriacao }}</p>
            <NuxtLink v-if="criacaoBloqueada?.destino" :to="criacaoBloqueada.destino" class="link-texto">{{ criacaoBloqueada.rotuloLink }} <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          </div>
          <UButton type="button" color="neutral" variant="outline" :disabled="ocupado" @click="fecharCriacao">Cancelar</UButton>
          <UButton type="submit" :loading="ocupado" :disabled="!estado || Boolean(criacaoBloqueada)" icon="i-lucide-play">Reservar capital e iniciar</UButton>
        </div>
      </form>
    </section>

    <template v-if="!criando || !podeGerenciar">
      <section aria-labelledby="experimentos-titulo" class="experimento-secao">
        <div class="experimento-cabecalho">
          <h2 id="experimentos-titulo">Experimentos</h2>
          <span v-if="estado" class="texto-meta">{{ quantidadeAtivos }} de 5 abertos</span>
        </div>
        <div v-if="!estado && erro" class="painel linha-carregando" role="status">Experimentos indisponíveis.</div>
        <EsqueletoCarregamento v-else-if="!estado" variante="cartoes" :quantidade="2" class="experimento-grade" rotulo="Carregando experimentos…" />
        <div v-else-if="execucoes.length" class="experimento-grade">
          <article v-for="linha in execucoes" :key="linha.experimento.id" class="painel experimento-cartao">
            <div class="experimento-cartao-cabecalho">
              <div>
                <h3>{{ linha.experimento.nome }}</h3>
                <p class="texto-meta">{{ linha.definicao.nome }} · {{ linha.definicao.intervalo }} · {{ formatarDataHora(linha.experimento.criadoEm, true) }}</p>
              </div>
              <SeloStatus :situacao="linha.experimento.status" />
            </div>
            <dl class="execucao-metricas">
              <div><dt>Patrimônio</dt><dd>{{ formatarDinheiro(linha.patrimonio) }} <small>USDT</small></dd></div>
              <div><dt>Retorno</dt><dd :class="{ positivo: (linha.retornoPct ?? 0) > 0, negativo: (linha.retornoPct ?? 0) < 0 }">{{ formatarPercentual(linha.retornoPct) }}</dd></div>
              <div><dt>Posições</dt><dd>{{ linha.abertas }}</dd></div>
            </dl>
            <p v-if="linha.experimento.motivo" class="ajuda experimento-motivo">{{ linha.experimento.motivo }}</p>
            <div class="experimento-cartao-acoes">
              <div class="texto-meta">
                <p>{{ linha.experimento.processadoEm ? 'Verificado ' + formatarDataHora(linha.experimento.processadoEm) : 'Aguardando processamento' }}</p>
                <p v-if="linha.experimento.intervencoesManuais">{{ linha.experimento.intervencoesManuais }} {{ linha.experimento.intervencoesManuais === 1 ? 'intervenção manual' : 'intervenções manuais' }}</p>
              </div>
              <div v-if="podeGerenciar && linha.experimento.status !== 'encerrado'" class="flex flex-wrap gap-1">
                <UButton
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :loading="pendente === linha.experimento.id"
                  :disabled="ocupado || Boolean(pendente)"
                  @click="definirEntradas(linha, linha.experimento.status === 'pausado' ? 'retomar' : 'pausar')"
                >{{ linha.experimento.status === 'pausado' ? 'Retomar entradas' : 'Pausar entradas' }}</UButton>
                <UButton color="error" variant="ghost" size="xs" :disabled="ocupado || Boolean(pendente)" @click="encerrando = linha">Encerrar</UButton>
              </div>
            </div>
          </article>
        </div>
        <div v-else class="painel estado-vazio">
          <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-flask-conical" /></span>
          <h3>Nenhum experimento demo</h3>
          <p>{{ podeGerenciar ? 'Conecte a Binance Demo e escolha uma estratégia para começar. Cada teste tem um orçamento próprio, dividido entre os 40 ativos.' : 'Os experimentos e suas posições aparecerão aqui quando o laboratório começar a operar na Demo.' }}</p>
          <NuxtLink to="/backtests" class="link-texto">Explorar testes históricos <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
        </div>
      </section>

      <section class="painel">
        <div class="painel-cabecalho posicoes-cabecalho">
          <h2>Posições abertas</h2>
          <div class="experimento-filtro">
            <label for="filtro-experimento" class="sr-only">Filtrar posições e ordens por experimento</label>
            <SeletorApp id="filtro-experimento" v-model="filtro" :opcoes="opcoesFiltro" />
          </div>
        </div>
        <div v-if="!estado && erro" class="linha-carregando" role="status">Posições indisponíveis.</div>
        <EsqueletoCarregamento v-else-if="!estado" :quantidade="3" rotulo="Carregando posições…" />
        <div v-else-if="!posicoes.length" class="estado-vazio">
          <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-layers" /></span>
          <h3>Nenhuma posição aberta</h3>
          <p>{{ filtro ? 'Este experimento não tem moedas em carteira agora.' : 'As moedas compradas pelos experimentos demo aparecem aqui com custo, preço atual e resultado.' }}</p>
        </div>
        <div v-else class="tabela-envoltorio">
          <table class="tabela-dados tabela-responsiva" role="table" aria-label="Posições abertas">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Ativo</th>
                <th scope="col" role="columnheader">Experimento</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Quantidade</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Preço médio (USDT)</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Valor atual (USDT)</th>
                <th scope="col" role="columnheader" class="alinhar-direita">Resultado aberto (USDT)</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="posicao in posicoes" :key="`${posicao.idExperimento}-${posicao.simbolo}`" role="row">
                <td role="cell" class="tabela-identidade">
                  <div class="tabela-moeda">
                    <AvatarMoeda :ativo="posicao.simbolo.replace('USDT', '')" pequeno />
                    <div class="tabela-nome"><strong>{{ posicao.simbolo.replace('USDT', ' / USDT') }}</strong><small class="so-celular">{{ nomeExperimento(posicao.idExperimento) }}</small></div>
                  </div>
                </td>
                <td role="cell" class="suave tabela-nome celula-desktop" data-rotulo="Experimento">{{ nomeExperimento(posicao.idExperimento) }}</td>
                <td role="cell" class="alinhar-direita" data-rotulo="Qtd.">{{ formatarDinheiro(posicao.quantidade, 8) }}</td>
                <td role="cell" class="alinhar-direita" data-rotulo="Preço médio">{{ formatarPreco(Number(posicao.custoBase) / posicao.quantidade) }}</td>
                <td role="cell" class="alinhar-direita" data-rotulo="Valor atual">{{ formatarDinheiro(posicao.valor) }}</td>
                <td role="cell" class="alinhar-direita celula-principal" :class="{ positivo: posicao.resultado > 0, negativo: posicao.resultado < 0 }" data-rotulo="Resultado aberto (USDT)">
                  {{ formatarDinheiro(posicao.resultado) }}
                  <span class="so-celular texto-meta">resultado aberto</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section id="historico" class="painel">
        <div class="painel-cabecalho"><h2>Histórico de ordens</h2><span class="texto-meta">{{ filtro ? nomeExperimento(filtro) : 'Binance Spot Demo' }}</span></div>
        <TabelaOrdens :id-experimento="filtro" />
      </section>
    </template>
  </div>

  <DialogoConfirmacao
    :aberto="Boolean(encerrando)"
    :ocupado="ocupado"
    perigo
    titulo="Encerrar este experimento?"
    descricao="As posições deste experimento serão vendidas a mercado na conta demo. Resíduos abaixo do mínimo da Binance serão identificados no resultado. O encerramento não pode ser desfeito."
    rotulo-confirmar="Encerrar experimento"
    @fechar="encerrando = null"
    @confirmar="fechar"
  />
</template>

<style scoped>
.previa-alocacao { display: grid; align-content: center; gap: .25rem; padding: .75rem .95rem; border: 1px solid var(--linha); border-radius: .625rem; background: var(--campo); }
.previa-alocacao > div { display: flex; justify-content: space-between; flex-wrap: wrap; gap: .2rem .6rem; align-items: baseline; }
.previa-alocacao span, .previa-alocacao p { color: var(--suave); font-size: .8125rem; }
.previa-alocacao strong { font-size: 1.375rem; font-variant-numeric: tabular-nums; }
.previa-alocacao small { color: var(--apagado); font-size: .75rem; }
.experimento-cabecalho { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; align-items: baseline; margin-bottom: .75rem; }
.experimento-grade { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.experimento-cartao { display: flex; flex-direction: column; min-width: 0; padding: var(--painel-espaco); }
.experimento-cartao-cabecalho, .experimento-cartao-acoes { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: .6rem .75rem; }
.experimento-cartao-cabecalho > div { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
.experimento-cartao-cabecalho h3 { font-size: 1.125rem; }
.experimento-cartao-cabecalho p { margin-top: .35rem; }
.execucao-metricas { display: grid; grid-template-columns: 1.3fr 1fr .6fr; gap: .5rem; padding-block: .85rem; margin-top: .75rem; border-top: 1px solid var(--linha); }
.execucao-metricas > div { min-width: 0; }
.execucao-metricas dt { color: var(--suave); font-size: .8125rem; }
.execucao-metricas dd { font-size: 1.1875rem; font-weight: 620; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.execucao-metricas dd small { color: var(--apagado); font-size: .75rem; font-weight: 480; }
.experimento-motivo { padding-bottom: .75rem; }
.experimento-cartao-acoes { margin-top: auto; padding-top: .65rem; border-top: 1px solid var(--linha); align-items: center; }
.experimento-filtro { width: min(100%, 16rem); }
.situacao-criacao { display: grid; justify-items: start; gap: .1rem; }
.situacao-criacao .link-texto { margin-block: -.4rem -.6rem; }
@media (max-width: 62rem) { .experimento-grade { grid-template-columns: minmax(0, 1fr); } }
/* Celular: data de verificação em cima e os botões do experimento grandes, dividindo a largura;
   o filtro de posições desce para baixo do título. */
@media (max-width: 35rem) {
  .experimento-cartao-cabecalho h3 { font-size: 1.0625rem; }
  .execucao-metricas dd { font-size: 1.0625rem; }
  .experimento-cartao-acoes { display: grid; gap: .6rem; }
  .experimento-cartao-acoes > .flex { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .experimento-cartao-acoes > .flex > * { width: 100%; justify-content: center; min-height: 2.75rem; font-size: .875rem; border: 1px solid var(--linha); }
  .posicoes-cabecalho .experimento-filtro { width: 100%; }
}
</style>
