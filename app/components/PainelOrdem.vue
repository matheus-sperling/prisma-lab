<script setup lang="ts">
import { formatarDinheiro, formatarPreco } from '../utils/formatar'
const { estado, api, atualizar, podeGerenciar, erro } = useLab(), mercado = useMercado(), toast = useToast()
const experimentoSelecionado = useState<string>('experimento-selecionado', () => '')
const lado = ref<'BUY' | 'SELL'>('BUY'), confirmacaoAberta = ref(false), ocupado = ref(false)
const lados = [
  { value: 'BUY', label: 'Comprar', icon: 'i-lucide-arrow-up-right', tom: 'verde' },
  { value: 'SELL', label: 'Vender', icon: 'i-lucide-arrow-down-right', tom: 'vermelho' },
] as const
const execucoes = computed(() => estado.value?.experimentos.filter(linha => ['ativo', 'pausado'].includes(linha.experimento.status)) ?? [])
const opcoesExperimento = computed(() => [
  { label: execucoes.value.length ? 'Escolha um experimento' : 'Nenhum disponível', value: '' },
  ...execucoes.value.map(linha => ({ label: linha.experimento.nome, value: linha.experimento.id })),
])
const execucaoSelecionada = computed(() => execucoes.value.find(linha => linha.experimento.id === experimentoSelecionado.value))
const saldo = computed(() => estado.value?.posicoes.find(item => item.idExperimento === experimentoSelecionado.value && item.simbolo === mercado.simbolo.value))
const ativo = computed(() => mercado.simbolo.value.replace('USDT', ''))
const cotacao = computed(() => mercado.cotacoes.value[mercado.simbolo.value])
const bloqueado = computed(() => {
  const configuracoes = estado.value?.configuracoes
  if (!configuracoes?.credenciaisProntas) return 'Configure a conexão com a Binance Demo para enviar ordens.'
  if (!configuracoes.ambientePermiteEnvio || !configuracoes.envioHabilitado) return 'O envio de ordens demo está suspenso nas configurações.'
  if (!execucoes.value.length) return 'Crie um experimento demo para reservar capital.'
  if (!execucaoSelecionada.value) return 'Selecione um experimento ativo ou pausado.'
  if (!saldo.value) return 'Não há reserva deste ativo no experimento.'
  if (lado.value === 'SELL') return Number(saldo.value.quantidade) > 0 ? '' : 'Este experimento não tem posição para vender.'
  if (execucaoSelecionada.value.experimento.status === 'pausado') return 'As novas compras estão pausadas neste experimento.'
  if (Number(saldo.value.quantidade) > 0) return 'Já existe uma posição aberta neste ativo.'
  return Number(saldo.value.caixa) > 0 ? '' : 'O caixa reservado para este ativo está zerado.'
})
const permitido = computed(() => podeGerenciar.value && !bloqueado.value)
const idRequisicao = ref('')
function confirmar() { idRequisicao.value = crypto.randomUUID(); confirmacaoAberta.value = true }
async function enviar() {
  ocupado.value = true
  try { const ordem = await api<{ status: string; ultimoErro: string | null }>('ordens/manual', { idExperimento: experimentoSelecionado.value, simbolo: mercado.simbolo.value, lado: lado.value, idRequisicao: idRequisicao.value }); toast.add({ title: ordem.status === 'FILLED' ? 'Operação demo executada' : 'Ordem registrada', description: ordem.ultimoErro ?? 'O estado confirmado está no histórico de operações.', color: ordem.status === 'REJECTED' ? 'error' : 'success' }); confirmacaoAberta.value = false; await atualizar() } catch { /* O useLab já mostra o erro; o mesmo idRequisicao fica para tentar de novo. */ } finally { ocupado.value = false }
}
</script>

<template>
  <section id="ordem-demo" class="painel ordem-painel">
    <div class="painel-cabecalho">
      <h2>Ordem demo</h2>
      <UIcon name="i-lucide-flask-conical" class="texto-meta text-lg" aria-hidden="true" />
    </div>
    <div v-if="!estado" class="linha-carregando" role="status">{{ erro ? 'Ordem demo indisponível.' : 'Aguardando dados do laboratório…' }}</div>
    <div v-else-if="!podeGerenciar" class="painel-corpo">
      <p class="ajuda">Seu acesso é de leitura. Acompanhe as execuções no histórico de ordens.</p>
      <NuxtLink to="/operacoes" class="link-texto">Ver operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
    </div>
    <div v-else class="painel-corpo ordem-formulario">
      <ControleSegmentos v-model="lado" :opcoes="lados" bloco rotulo="Tipo de operação" />
      <div class="formulario-grupo">
        <label for="ordem-experimento">Experimento</label>
        <SeletorApp id="ordem-experimento" v-model="experimentoSelecionado" :opcoes="opcoesExperimento" :desabilitado="!execucoes.length" />
      </div>
      <dl class="detalhe-lista ordem-resumo">
        <div class="detalhe-linha"><dt>Par</dt><dd>{{ ativo }} / USDT</dd></div>
        <div class="detalhe-linha"><dt>Tipo de ordem</dt><dd>A mercado</dd></div>
        <div class="detalhe-linha"><dt>Preço de referência</dt><dd class="numerico">{{ cotacao ? formatarPreco(cotacao.preco) : '—' }}</dd></div>
        <div class="detalhe-linha"><dt>Caixa reservado</dt><dd class="numerico">{{ saldo ? formatarDinheiro(saldo.caixa) : '—' }} <span class="unidade">USDT</span></dd></div>
        <div class="detalhe-linha"><dt>Posição do experimento</dt><dd class="numerico">{{ saldo ? formatarPreco(saldo.quantidade) : '—' }} <span class="unidade">{{ ativo }}</span></dd></div>
      </dl>
      <UButton
        block
        class="ordem-enviar"
        :color="lado === 'BUY' ? 'success' : 'error'"
        :disabled="!permitido"
        :icon="lado === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'"
        @click="confirmar"
      >{{ lado === 'BUY' ? 'Comprar' : 'Vender' }} {{ ativo }}</UButton>
      <div v-if="bloqueado" class="info-compacta">
        <UIcon name="i-lucide-info" aria-hidden="true" />
        <div>
          <p>{{ bloqueado }}</p>
          <NuxtLink
            v-if="!estado.configuracoes.credenciaisProntas || !estado.configuracoes.ambientePermiteEnvio || !estado.configuracoes.envioHabilitado"
            :to="estado.configuracoes.credenciaisProntas ? '/configuracoes#execucao' : '/configuracoes#conexao'"
            class="link-texto"
          >
            Abrir configurações <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
          <NuxtLink v-else-if="!execucoes.length" to="/operacoes" class="link-texto">
            Abrir operações demo <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
      </div>
      <p v-else class="ajuda">A operação usa a reserva desta moeda. A intervenção manual fica registrada na pesquisa.</p>
    </div>
    <DialogoConfirmacao
      :aberto="confirmacaoAberta"
      :ocupado="ocupado"
      :titulo="`${lado === 'BUY' ? 'Comprar' : 'Vender'} ${ativo} na Demo?`"
      :descricao="lado === 'BUY'
        ? `Usar até ${formatarDinheiro(Number(saldo?.caixa ?? 0) / 1.01)} USDT da reserva deste experimento. A execução será a mercado, com preço confirmado pela Binance Demo.`
        : `Vender a posição de ${formatarPreco(saldo?.quantidade)} pertencente a este experimento. A operação será registrada como intervenção manual.`"
      rotulo-confirmar="Enviar ordem demo"
      @fechar="confirmacaoAberta = false"
      @confirmar="enviar"
    />
  </section>
</template>

<style scoped>
/* No desktop o boleto acompanha o gráfico durante a rolagem. */
@media (min-width: 77.01rem) { .ordem-painel { position: sticky; top: 5rem; } }
.ordem-formulario { display: grid; gap: 1rem; }
.ordem-resumo { padding-inline: .9rem; border: 1px solid var(--linha-suave); border-radius: var(--raio-controle); background: rgb(255 255 255 / .015); }
.ordem-resumo dd { font-size: .8125rem; }
.ordem-resumo .unidade { color: var(--apagado); font-family: var(--fonte-sans); font-size: .6875rem; letter-spacing: .04em; }
.ordem-enviar:disabled { opacity: 1; background: rgb(255 255 255 / .03); color: var(--apagado); box-shadow: inset 0 0 0 1px var(--linha); }
.info-compacta .link-texto { margin-block: 0 -.5rem; }
</style>
