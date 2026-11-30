<script setup lang="ts">
import type { DetalheBacktest, ResumoBacktest } from '#shared/types/api'
import { formatarDinheiro, formatarPercentual } from '../utils/formatar'
import { rolarAteSecao } from '~/composables/coreografia'
import { GRAFICO } from '../utils/tema-grafico'

const { estado, podeGerenciar, api, atualizar, erro } = useLab()
const rota = useRoute()
const toast = useToast()
const versaoSelecionada = ref('')
const opcoesEstrategia = computed(() => estado.value?.estrategias.length
  ? estado.value.estrategias.map(linha => ({ label: `${linha.nome} · ${linha.definicao.intervalo} · v${linha.versaoAtual}`, value: linha.idVersao }))
  : [{ label: 'Nenhuma estratégia disponível', value: '' }])
const capital = ref(1000)
const taxa = ref(.1)
const slippage = ref(.05)
const ocupado = ref(false)
const msDia = 86400000
const dia = (tempo: number) => new Date(tempo).toISOString().slice(0, 10)
const dataTeste = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const ultimoDia = dia(Date.now() - msDia)
const dataInicio = ref(dia(Math.max(Date.UTC(2026, 9, 3), Date.now() - 30 * msDia)))
const dataFim = ref(ultimoDia)
const fimMaisRecente = computed(() => dataInicio.value ? dia(Math.min(Date.parse(ultimoDia), Date.parse(dataInicio.value) + 179 * msDia)) : ultimoDia)
const idSelecionado = ref('')
const detalhes = ref<Record<string, DetalheBacktest>>({})
const idsComparados = ref<string[]>([])
const carregandoDetalhes = reactive(new Set<string>())
const detalhesComFalha = reactive(new Set<string>())
const painelResultado = useTemplateRef<HTMLElement>('painelResultado')
const testes = computed(() => estado.value?.backtests ?? [])
const testeSelecionado = computed(() => testes.value.find(teste => teste.id === idSelecionado.value))
const resultado = computed(() => detalhes.value[idSelecionado.value]?.resultado)
const cobertura = computed(() => resultado.value?.cobertura.filter(linha => linha.aviso) ?? [])
const repetindo = ref('')
const formatarTaxa = (valor: number) => `${formatarDinheiro(valor)}%`
// Taxa e slippage ficam num grupo recolhível, com os valores no título: explícitos sem pesar no
// formulário. Se o envio esbarrar num campo inválido lá dentro, o grupo abre para mostrar.
const custosAbertos = ref(false)
function revelarInvalido(evento: Event) {
  // Direto no DOM, na hora: o navegador tenta focar o campo logo depois deste evento, antes de o
  // Vue atualizar a tela. O @toggle do <details> sincroniza o estado.
  const grupo = (evento.target as HTMLElement | null)?.closest<HTMLDetailsElement>('.bt-custos')
  if (grupo) grupo.open = true
}

watchEffect(() => {
  if (versaoSelecionada.value || !estado.value?.estrategias.length) return
  versaoSelecionada.value = (estado.value.estrategias.find(linha => linha.id === rota.query.estrategia) ?? estado.value.estrategias[0])!.idVersao
})

async function iniciar() {
  ocupado.value = true
  try {
    const teste = await api<{ id: string }>('backtests', {
      idVersaoEstrategia: versaoSelecionada.value,
      opcoes: {
        inicio: Date.parse(`${dataInicio.value}T00:00:00Z`),
        fim: Date.parse(`${dataFim.value}T23:59:59.999Z`),
        capitalInicial: capital.value,
        taxa: taxa.value / 100,
        slippage: slippage.value / 100,
      },
    })
    await atualizar()
    await abrir(teste.id)
    toast.add({ title: 'Backtest adicionado à fila', description: 'O processamento continua mesmo com esta página fechada.', color: 'success' })
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { ocupado.value = false }
}

async function carregarDetalhe(id: string) {
  if (detalhes.value[id]?.resultado || carregandoDetalhes.has(id)) return
  carregandoDetalhes.add(id)
  detalhesComFalha.delete(id)
  try { detalhes.value[id] = await api<DetalheBacktest>(`backtests/${id}`) }
  catch { detalhesComFalha.add(id) }
  finally { carregandoDetalhes.delete(id) }
}

async function abrir(id: string) {
  idSelecionado.value = id
  if (testeSelecionado.value?.status === 'concluido') void carregarDetalhe(id)
  await nextTick()
  painelResultado.value?.focus({ preventScroll: true })
  rolarAteSecao(painelResultado.value)
}

watch(() => testeSelecionado.value?.status, situacao => {
  if (situacao === 'concluido' && !detalhesComFalha.has(idSelecionado.value)) void carregarDetalhe(idSelecionado.value)
})

async function alternarComparacao(id: string, evento: Event) {
  const entrada = evento.target as HTMLInputElement
  if (!entrada.checked) {
    idsComparados.value = idsComparados.value.filter(valor => valor !== id)
    return
  }
  if (idsComparados.value.length >= 3) {
    entrada.checked = false
    toast.add({ title: 'Selecione até três testes para comparar', color: 'warning' })
    return
  }
  idsComparados.value.push(id)
  await carregarDetalhe(id)
  if (!detalhes.value[id]?.resultado) idsComparados.value = idsComparados.value.filter(valor => valor !== id)
}

const curvas = computed(() => {
  const teste = detalhes.value[idSelecionado.value]
  if (!teste?.resultado) return []
  const referencia = teste.resultado
  return [
    { id: teste.id, nome: teste.definicao.nome, cor: GRAFICO.coresSeries[0], dados: referencia.patrimonio.map(ponto => [ponto.tempo, (ponto.patrimonio / referencia.capitalInicial - 1) * 100] as [number, number]) },
    { id: 'referencia', nome: 'Comprar e manter', cor: GRAFICO.referencia, tracejada: true, dados: referencia.patrimonio.map(ponto => [ponto.tempo, (ponto.referencia / referencia.capitalInicial - 1) * 100] as [number, number]) },
    ...idsComparados.value.filter(id => id !== idSelecionado.value).flatMap(id => {
      const comparacao = detalhes.value[id]
      if (!comparacao?.resultado) return []
      const { patrimonio, capitalInicial } = comparacao.resultado
      return [{ id, nome: `${comparacao.definicao.nome} · ${dataTeste.format(comparacao.opcoes.inicio)}`, dados: patrimonio.map(ponto => [ponto.tempo, (ponto.patrimonio / capitalInicial - 1) * 100] as [number, number]) }]
    }),
  ]
})

async function repetir(id: string) {
  repetindo.value = id
  try {
    await api(`backtests/${id}/repetir`, {})
    await atualizar()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { repetindo.value = '' }
}

const estaProcessando = (teste: ResumoBacktest) => ['na_fila', 'executando'].includes(teste.status)
</script>

<template>
  <TituloPagina titulo="Testes históricos" descricao="Compare estratégias usando a mesma carteira de 40 ativos, com custos e períodos explícitos.">
    <NuxtLink to="/metodologia#backtests" class="link-texto">Metodologia dos testes <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
  </TituloPagina>
  <div class="pagina-pilha">
    <section v-if="podeGerenciar" class="painel">
      <div class="painel-cabecalho"><h2>Configurar backtest</h2></div>
      <form class="painel-corpo" @submit.prevent="iniciar" @invalid.capture="revelarInvalido">
        <div class="formulario-backtest">
          <div class="bt-estrategia">
            <label for="bt-estrategia">Estratégia e versão</label>
            <SeletorApp id="bt-estrategia" v-model="versaoSelecionada" :opcoes="opcoesEstrategia" :desabilitado="!estado?.estrategias.length" obrigatorio />
          </div>
          <div>
            <label for="bt-inicio">Início (UTC)</label>
            <input id="bt-inicio" v-model="dataInicio" type="date" min="2026-10-03" :max="dataFim || ultimoDia" required />
          </div>
          <div>
            <label for="bt-fim">Fim (UTC)</label>
            <input id="bt-fim" v-model="dataFim" type="date" :min="dataInicio" :max="fimMaisRecente" required />
          </div>
          <div class="formulario-grupo bt-capital">
            <label for="bt-capital">Capital inicial (USDT)</label>
            <input id="bt-capital" v-model.number="capital" type="number" min="50" max="100000000" step="any" required aria-describedby="bt-capital-ajuda" />
            <small id="bt-capital-ajuda">Mínimo de 50 USDT, dividido igualmente entre os 40 ativos.</small>
          </div>
          <details class="bt-custos" :open="custosAbertos" @toggle="custosAbertos = ($event.target as HTMLDetailsElement).open">
            <summary>
              <UIcon name="i-lucide-chevron-right" class="bt-custos-seta" aria-hidden="true" />
              <span>Custos simulados</span>
              <span class="bt-custos-valores">taxa {{ formatarDinheiro(Number(taxa) || 0) }}% · slippage {{ formatarDinheiro(Number(slippage) || 0) }}%</span>
            </summary>
            <div class="bt-custos-campos">
              <div class="formulario-grupo">
                <label for="bt-taxa">Taxa por ordem (%)</label>
                <input id="bt-taxa" v-model.number="taxa" type="number" min="0" max="5" step="0.01" required aria-describedby="bt-custos-ajuda" />
              </div>
              <div class="formulario-grupo">
                <label for="bt-slippage">Slippage (%)</label>
                <input id="bt-slippage" v-model.number="slippage" type="number" min="0" max="5" step="0.01" required aria-describedby="bt-custos-ajuda" />
              </div>
              <p id="bt-custos-ajuda" class="texto-meta">Entre 0 e 5% cada. Aplicados a todas as compras e vendas simuladas.</p>
            </div>
          </details>
        </div>
        <div class="secao-acoes">
          <NuxtLink v-if="!estado?.estrategias.length" to="/estrategias" class="link-texto mr-auto">Criar uma estratégia <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
          <p v-else class="ajuda">Escolha até 180 dias completos. As ordens são simuladas na abertura da vela seguinte ao sinal.</p>
          <UButton type="submit" icon="i-lucide-play" :loading="ocupado" :disabled="!versaoSelecionada">Executar backtest</UButton>
        </div>
      </form>
    </section>

    <section class="painel">
      <div class="painel-cabecalho">
        <div>
          <h2>Testes registrados</h2>
          <p>Marque até três testes concluídos para adicionar suas curvas ao resultado aberto.</p>
        </div>
        <span v-if="idsComparados.length" class="etiqueta">{{ idsComparados.length }} {{ idsComparados.length === 1 ? 'selecionado' : 'selecionados' }}</span>
      </div>
      <div v-if="!estado && erro" class="linha-carregando" role="status">Testes indisponíveis.</div>
      <EsqueletoCarregamento v-else-if="!estado" :quantidade="3" rotulo="Carregando testes…" />
      <div v-else-if="!testes.length" class="estado-vazio">
        <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-flask-conical" /></span>
        <h3>Nenhum teste histórico</h3>
        <p>{{ podeGerenciar ? 'Escolha uma estratégia e um período para executar o primeiro teste.' : 'Os resultados aparecerão aqui quando o laboratório registrar seus primeiros testes.' }}</p>
      </div>
      <div v-else class="tabela-envoltorio">
        <table class="tabela-dados tabela-responsiva tabela-backtest" role="table" aria-label="Testes registrados">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Estratégia</th>
              <th scope="col" role="columnheader">Período</th>
              <th scope="col" role="columnheader">Status</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Retorno líquido</th>
              <th scope="col" role="columnheader" class="alinhar-direita">Drawdown máximo</th>
              <th scope="col" role="columnheader">Comparar</th>
              <th scope="col" role="columnheader"><span class="sr-only">Ações do teste</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr v-for="teste in testes" :key="teste.id" :class="{ 'teste-selecionado': idSelecionado === teste.id }" role="row">
              <td role="cell" class="tabela-identidade">
                <strong>{{ teste.definicao.nome }}</strong>
                <span class="texto-meta block mt-1">{{ teste.definicao.intervalo }} · {{ formatarDinheiro(teste.opcoes.capitalInicial) }} USDT</span>
              </td>
              <td role="cell" class="suave" data-rotulo="Período">
                <span class="whitespace-nowrap">{{ dataTeste.format(teste.opcoes.inicio) }}</span> a <span class="whitespace-nowrap">{{ dataTeste.format(teste.opcoes.fim) }}</span>
              </td>
              <td role="cell">
                <SeloStatus :situacao="teste.status" />
                <span v-if="estaProcessando(teste)" class="teste-progresso-envoltorio">
                  <progress class="teste-progresso" :value="teste.progresso" max="100" :aria-label="`Progresso de ${teste.definicao.nome}`" />
                  <span v-if="teste.status === 'executando'" class="teste-progresso-valor" aria-hidden="true">{{ Math.round(teste.progresso) }}%</span>
                </span>
                <span v-if="teste.erro" class="block text-xs negativo mt-1 max-w-48">{{ teste.erro }}</span>
              </td>
              <td role="cell" class="alinhar-direita celula-principal" data-rotulo="Retorno líquido" :class="{ positivo: (teste.metricas?.retornoPct ?? 0) > 0, negativo: (teste.metricas?.retornoPct ?? 0) < 0 }">
                {{ formatarPercentual(teste.metricas?.retornoPct) }}
                <span class="so-celular texto-meta">retorno líquido</span>
              </td>
              <td role="cell" class="alinhar-direita suave" data-rotulo="Drawdown">{{ teste.metricas ? `${formatarDinheiro(teste.metricas.drawdownMaximoPct)}%` : '—' }}</td>
              <td role="cell" class="celula-comparacao">
                <label class="comparar-marcacao">
                  <input type="checkbox" :aria-label="`Comparar ${teste.definicao.nome}`" :disabled="teste.status !== 'concluido' || carregandoDetalhes.has(teste.id)" :checked="idsComparados.includes(teste.id)" @change="alternarComparacao(teste.id, $event)" />
                  <span>Comparar</span>
                </label>
              </td>
              <td role="cell" class="tabela-acao alinhar-direita">
                <button v-if="teste.status === 'falhou' && podeGerenciar" type="button" class="link-texto" :disabled="Boolean(repetindo)" @click="repetir(teste.id)">{{ repetindo === teste.id ? 'Reenviando…' : 'Tentar novamente' }}</button>
                <button
                  v-else
                  type="button"
                  class="link-texto"
                  :aria-current="idSelecionado === teste.id ? 'true' : undefined"
                  @click="abrir(teste.id)"
                >{{ teste.status === 'concluido' ? 'Ver resultado' : 'Ver status' }} <span class="sr-only">de {{ teste.definicao.nome }}</span><UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="testeSelecionado" ref="painelResultado" tabindex="-1" class="resultado-painel pagina-pilha" aria-label="Resultado selecionado">
      <div v-if="!resultado" class="painel">
        <div class="painel-cabecalho"><h2>{{ testeSelecionado.definicao.nome }}</h2><SeloStatus :situacao="testeSelecionado.status" /></div>
        <div class="painel-corpo">
          <p v-if="detalhesComFalha.has(idSelecionado)" class="ajuda" role="alert">Não foi possível carregar o resultado.</p>
          <p v-else class="ajuda" role="status">{{ testeSelecionado.erro ?? (testeSelecionado.status === 'concluido' ? 'Carregando resultado…' : 'O resultado estará disponível quando o processamento terminar.') }}</p>
          <button v-if="detalhesComFalha.has(idSelecionado)" type="button" class="link-texto" @click="carregarDetalhe(idSelecionado)">Carregar novamente</button>
        </div>
      </div>
      <template v-else>
        <div class="resultado-cabecalho">
          <div>
            <h2>{{ testeSelecionado.definicao.nome }}</h2>
            <p class="ajuda">{{ dataTeste.format(testeSelecionado.opcoes.inicio) }} a {{ dataTeste.format(testeSelecionado.opcoes.fim) }} (UTC) · Velas de {{ testeSelecionado.definicao.intervalo }} · Custos incluídos</p>
          </div>
          <div class="resultado-exportacoes">
            <UButton :to="`/api/lab/backtests/${idSelecionado}/exportar?formato=csv`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Operações CSV</UButton>
            <UButton :to="`/api/lab/backtests/${idSelecionado}/exportar`" external color="neutral" variant="outline" size="sm" icon="i-lucide-braces">Resultado JSON</UButton>
          </div>
        </div>
        <dl class="metricas-grade" data-inclinacao aria-label="Métricas do resultado">
          <div class="metrica-cartao"><dt class="metrica-topo">Retorno líquido</dt><dd class="metrica-valor" :class="{ positivo: resultado.retornoPct > 0, negativo: resultado.retornoPct < 0 }"><ContadorAnimado :key="idSelecionado" :valor="resultado.retornoPct" :formatador="formatarPercentual" /></dd><dd class="metrica-rodape">{{ formatarDinheiro(resultado.resultadoLiquido) }} USDT</dd></div>
          <div class="metrica-cartao"><dt class="metrica-topo">Drawdown máximo</dt><dd class="metrica-valor"><ContadorAnimado :key="idSelecionado" :valor="resultado.drawdownMaximoPct" :formatador="formatarTaxa" /></dd><dd class="metrica-rodape">Maior queda a partir de um pico</dd></div>
          <div class="metrica-cartao"><dt class="metrica-topo">Taxa de acerto</dt><dd class="metrica-valor"><template v-if="resultado.taxaAcerto === null">—</template><ContadorAnimado v-else :key="idSelecionado" :valor="resultado.taxaAcerto" :formatador="formatarTaxa" /></dd><dd class="metrica-rodape">{{ resultado.operacoesFechadas }} operações encerradas</dd></div>
          <div class="metrica-cartao"><dt class="metrica-topo">Comprar e manter</dt><dd class="metrica-valor" :class="{ positivo: resultado.retornoReferenciaPct > 0, negativo: resultado.retornoReferenciaPct < 0 }"><ContadorAnimado :key="idSelecionado" :valor="resultado.retornoReferenciaPct" :formatador="formatarPercentual" /></dd><dd class="metrica-rodape">Mesma carteira e capital inicial</dd></div>
        </dl>
        <section class="painel">
          <div class="painel-cabecalho"><div><h2>Retorno acumulado</h2><p>Variação percentual sobre o capital inicial de cada teste.</p></div></div>
          <div class="painel-corpo">
            <ClientOnly>
              <GraficoLinha :series="curvas" percentual :altura="316" />
              <template #fallback><div class="linha-carregando" role="status">Preparando gráfico…</div></template>
            </ClientOnly>
          </div>
        </section>
        <section class="painel">
          <div class="painel-cabecalho">
            <h2>Registro e reprodução</h2>
            <UButton :to="`/api/lab/backtests/${idSelecionado}/dados`" external color="neutral" variant="outline" size="sm" icon="i-lucide-download">Exportar dados de entrada</UButton>
          </div>
          <div class="painel-corpo reproducao">
            <dl class="detalhe-lista">
              <div class="detalhe-linha"><dt>Taxas simuladas</dt><dd>{{ formatarDinheiro(resultado.taxasTotais) }} USDT</dd></div>
              <div class="detalhe-linha"><dt>Fator de lucro</dt><dd>{{ resultado.fatorLucro === null ? 'Não definido' : formatarDinheiro(resultado.fatorLucro) }}</dd></div>
              <div class="detalhe-linha"><dt>Versão do motor</dt><dd>{{ resultado.versaoMotor }}</dd></div>
              <div class="detalhe-linha"><dt>Ativos com observação de cobertura</dt><dd>{{ cobertura.length }}</dd></div>
            </dl>
            <ul v-if="cobertura.length" class="info-compacta cobertura-lista">
              <li v-for="linha in cobertura" :key="linha.simbolo"><strong>{{ linha.simbolo }}</strong> · {{ linha.aviso }}</li>
            </ul>
            <div><p class="campo-rotulo">SHA-256 dos dados</p><pre class="bloco-codigo">{{ resultado.hashDados }}</pre></div>
            <p class="ajuda">As posições ainda abertas são avaliadas pelo último fechamento disponível. O patrimônio também inclui o saldo em caixa.</p>
          </div>
        </section>
      </template>
    </section>
  </div>
</template>

<style scoped>
.formulario-backtest { display: grid; grid-template-columns: minmax(0, 1.45fr) repeat(2, minmax(0, 1fr)); gap: .9rem 1rem; }
.teste-selecionado { background: color-mix(in srgb, var(--destaque) 8%, var(--painel)); }
.teste-progresso-envoltorio { display: flex; align-items: center; gap: .5rem; margin-top: .55rem; }
.teste-progresso { display: block; width: 6rem; max-width: 100%; height: .35rem; accent-color: var(--destaque); }
.teste-progresso-valor { color: var(--suave); font-family: var(--fonte-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
/* Custos simulados: ao lado do capital, com o título alinhado ao campo (desce a altura do rótulo). */
.bt-custos { grid-column: 2 / -1; align-self: start; margin-top: calc(.8125rem * 1.55 + .45rem); border: 1px solid var(--linha-suave); border-radius: var(--raio-controle); background: rgb(255 255 255 / .012); }
.bt-custos summary { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .6rem; min-height: 2.75rem; padding: .5rem .8rem; color: var(--suave); font-size: .8125rem; font-weight: 520; cursor: pointer; list-style: none; border-radius: inherit; }
.bt-custos summary::-webkit-details-marker { display: none; }
.bt-custos summary:hover { color: var(--texto); }
.bt-custos-seta { flex: none; color: var(--apagado); transition: transform .16s ease-out; }
.bt-custos[open] .bt-custos-seta { transform: rotate(90deg); }
.bt-custos-valores { margin-inline-start: auto; color: var(--apagado); font-family: var(--fonte-mono); font-size: .75rem; font-variant-numeric: tabular-nums; }
.bt-custos-campos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem 1rem; padding: .25rem .8rem .9rem; }
.bt-custos-campos > p { grid-column: 1 / -1; }
.bt-custos:has(:user-invalid) { border-color: rgb(255 154 166 / .4); }
.bt-custos:has(:user-invalid) .bt-custos-campos > p { color: var(--vermelho); }
.celula-comparacao { text-align: center; }
.comparar-marcacao { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.75rem; margin: 0; }
.comparar-marcacao span { display: none; }
.resultado-cabecalho, .resultado-exportacoes { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.resultado-cabecalho { justify-content: space-between; }
.resultado-cabecalho h2 { font-size: 1.5rem; margin-bottom: .35rem; }
.resultado-painel { padding-top: .45rem; }
.reproducao { display: grid; gap: 1rem; }
.cobertura-lista { display: grid; gap: .35rem; }
@container (min-width: 42rem) and (max-width: 49rem) {
  .tabela-backtest { --tabela-espaco: .45rem; }
  .tabela-backtest td { font-size: .8125rem; }
}
@container (max-width: 42rem) {
  .comparar-marcacao span { display: inline; }
  /* Comparar e abrir o resultado ficam juntos, numa linha própria. */
  .tabela-backtest tbody tr::after { order: 4; flex-basis: 100%; height: 0; content: ''; }
  .tabela-backtest td.celula-comparacao, .tabela-backtest td.tabela-acao { order: 5; }
  .tabela-backtest .comparar-marcacao { min-height: 2.25rem; }
  .tabela-backtest .teste-progresso-envoltorio { display: inline-flex; vertical-align: middle; margin: 0 0 0 .5rem; }
}
@media (pointer: coarse) {
  .tabela-backtest .comparar-marcacao { min-height: 2.75rem; }
}
@media (max-width: 42rem) {
  .formulario-backtest { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .bt-estrategia, .bt-capital, .bt-custos { grid-column: 1 / -1; }
  .bt-custos { margin-top: 0; }
}
</style>
