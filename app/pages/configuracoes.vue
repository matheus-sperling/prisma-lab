<script setup lang="ts">
import type { PapelConvite, ConviteLab } from '#shared/types/api'
import { formatarDataHora, formatarDinheiro } from '../utils/formatar'

const { estado, podeGerenciar, api, atualizar, erro } = useLab()
const toast = useToast()
const operacao = ref<'conexao' | 'configuracoes' | 'trabalhador' | ''>('')
// `asset`, `free` e `locked` são campos da Binance.
const conexao = ref<{ podeOperar: boolean; saldos: { asset: string; free: string; locked: string }[] } | null>(null)
const armazenamento = ref<{ bytes: number; limiteGratuitoBytes: number } | null>(null)
const situacaoArmazenamento = ref<'carregando' | 'pronto' | 'erro'>('carregando')
const convites = ref<ConviteLab[] | null>(null)
const erroCarregarConvites = ref(false)
const formularioConvite = reactive({ email: '', papel: 'orientador' as PapelConvite, dias: 7 })
const conviteOcupado = ref(false)
const linkConvite = ref('')
const alvoRevogacao = ref<ConviteLab | null>(null)
const confirmarHabilitar = ref(false)
const agendamento = ref<{ url: string; autorizacao: string; agenda: string; fusoHorario: string; metodo: string } | null>(null)
const carregandoAgendamento = ref(false)
// Endereço do projeto na Vercel, que ainda se chama tcc-projeto.
const ambienteVercel = 'https://vercel.com/matheus-sperlings-projects/tcc-projeto/settings/environment-variables'
const instrucoesAmbiente = ['BINANCE_DEMO_API_KEY', 'BINANCE_DEMO_API_SECRET', 'ALLOW_DEMO_TRADING=true'].join('\n')
const instrucoesAgendamento = computed(() => agendamento.value
  ? [`${agendamento.value.metodo} ${agendamento.value.url}`, `Cron: ${agendamento.value.agenda}`, `Fuso: ${agendamento.value.fusoHorario}`, `Authorization: ${agendamento.value.autorizacao}`].join('\n')
  : '')
const secoes = [
  { id: 'perfil', rotulo: 'Conta do Google' },
  { id: 'convidados', rotulo: 'Convidados' },
  { id: 'conexao', rotulo: 'Binance Spot Demo' },
  { id: 'execucao', rotulo: 'Controle de execução' },
  { id: 'agendamento', rotulo: 'Agendamento' },
  { id: 'armazenamento', rotulo: 'Armazenamento' },
]

// Num acesso direto a página entra mostrando só "Carregando…": quando os dados chegam, os painéis
// entram em cascata em vez de aparecer de uma vez.
const conteudo = useTemplateRef<HTMLElement>('conteudo')
watch(() => Boolean(estado.value), async (pronto, estavaPronto) => {
  if (!pronto || estavaPronto) return
  await nextTick()
  revelarConteudo(conteudo.value)
})

async function carregarArmazenamento() {
  situacaoArmazenamento.value = 'carregando'
  try {
    armazenamento.value = await api<typeof armazenamento.value>('armazenamento')
    situacaoArmazenamento.value = 'pronto'
  } catch { situacaoArmazenamento.value = 'erro' }
}

async function carregarConvites() {
  erroCarregarConvites.value = false
  try { convites.value = await api<ConviteLab[]>('convites') }
  catch { erroCarregarConvites.value = true }
}

watch(podeGerenciar, ativo => {
  if (!ativo) return
  void carregarArmazenamento()
  void carregarConvites()
}, { immediate: true })

async function conectar() {
  operacao.value = 'conexao'
  try {
    conexao.value = await api('conexao', {})
    toast.add({ title: 'Conexão Binance Demo validada', color: 'success' })
    await atualizar()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { operacao.value = '' }
}

async function definirHabilitado(habilitado: boolean) {
  operacao.value = 'configuracoes'
  try {
    await api('configuracoes', { envioHabilitado: habilitado })
    confirmarHabilitar.value = false
    await atualizar()
  } catch { /* O controle continua disponível para tentar de novo. */ }
  finally { operacao.value = '' }
}

async function executar() {
  operacao.value = 'trabalhador'
  try {
    await api('trabalhador', {})
    toast.add({ title: 'Processamento solicitado', description: 'O painel será atualizado quando os dados forem confirmados.', color: 'success' })
    await atualizar()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { operacao.value = '' }
}

async function convidar() {
  conviteOcupado.value = true
  linkConvite.value = ''
  try {
    const { caminho } = await api<{ caminho: string }>('convites', { ...formularioConvite })
    linkConvite.value = window.location.origin + caminho
    formularioConvite.email = ''
    await carregarConvites()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { conviteOcupado.value = false }
}

async function revogar() {
  if (!alvoRevogacao.value) return
  conviteOcupado.value = true
  try {
    await api(`convites/${alvoRevogacao.value.id}/revogar`, {})
    alvoRevogacao.value = null
    await carregarConvites()
  } catch { /* O diálogo continua aberto para tentar de novo. */ }
  finally { conviteOcupado.value = false }
}

function situacaoConvite(convite: ConviteLab) {
  if (convite.revogadoEm) return { rotulo: 'Revogado', classe: '' }
  if (Date.parse(convite.expiraEm) <= Date.now()) return { rotulo: 'Expirado', classe: 'alerta' }
  return convite.resgatadoEm ? { rotulo: 'Ativo', classe: 'positivo' } : { rotulo: 'Aguardando acesso', classe: '' }
}
const linhasConvite = computed(() => convites.value?.map(linha => ({ ...linha, situacao: situacaoConvite(linha) })) ?? [])

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast.add({ title: 'Copiado para a área de transferência', color: 'success' })
  } catch { toast.add({ title: 'Selecione e copie o conteúdo manualmente', color: 'warning' }) }
}

async function mostrarAgendador() {
  carregandoAgendamento.value = true
  try { agendamento.value = await api('agendador') }
  catch { /* O useLab já mostra o erro da API. */ }
  finally { carregandoAgendamento.value = false }
}
</script>

<template>
  <TituloPagina titulo="Configurações" descricao="Gerencie acessos, execução demo e serviços do laboratório." />
  <div v-if="!estado && erro" class="painel linha-carregando" role="status">Configurações indisponíveis.</div>
  <EsqueletoCarregamento v-else-if="!estado" variante="cartoes" :quantidade="2" class="configuracoes-esqueleto" rotulo="Carregando configurações…" />
  <section v-else-if="!podeGerenciar" ref="conteudo" class="painel estado-vazio">
    <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-lock-keyhole" /></span>
    <h2>Acesso de leitura</h2>
    <p>Avaliadores acompanham a pesquisa sem alterar o laboratório. Você pode consultar a carteira, os testes e as operações.</p>
    <NuxtLink to="/" class="link-texto">Voltar para a visão geral <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
  </section>
  <div v-else ref="conteudo" class="detalhe-disposicao">
    <NavegacaoSecoes :secoes="secoes" />
    <div class="configuracoes-conteudo pagina-pilha">
      <ConfiguracoesPerfilGoogle />

      <section id="convidados" class="painel">
        <div class="painel-cabecalho">
          <div><h2>Orientadores e avaliadores</h2><p>Orientadores têm acesso completo, como o administrador. Avaliadores acompanham com acesso de leitura.</p></div>
        </div>
        <div class="painel-corpo">
          <form class="formulario-grade" @submit.prevent="convidar">
            <div class="formulario-grupo convite-email">
              <label for="convite-email-campo">E-mail da Conta do Google</label>
              <input id="convite-email-campo" v-model="formularioConvite.email" autocomplete="off" type="email" maxlength="320" required />
              <small>O nome e a foto vêm da própria Conta do Google quando o convite for usado.</small>
            </div>
            <div class="formulario-grupo">
              <label for="convite-papel">Tipo de acesso</label>
              <SeletorApp id="convite-papel" v-model="formularioConvite.papel" :opcoes="[{ label: 'Orientador', value: 'orientador' }, { label: 'Avaliador', value: 'avaliador' }]" />
            </div>
            <div class="formulario-grupo">
              <label for="convite-dias">Validade</label>
              <SeletorApp id="convite-dias" v-model="formularioConvite.dias" :opcoes="[{ label: '7 dias', value: 7 }, { label: '14 dias', value: 14 }, { label: '30 dias', value: 30 }]" />
            </div>
            <div class="convite-enviar"><UButton type="submit" :loading="conviteOcupado && !alvoRevogacao" :disabled="conviteOcupado" icon="i-lucide-link">Gerar convite</UButton></div>
          </form>
          <div v-if="linkConvite" class="convite-link">
            <p class="ajuda" role="status">Envie este link ao e-mail indicado. O convidado ativa o acesso uma vez e depois entra com a mesma Conta do Google.</p>
            <pre class="bloco-codigo">{{ linkConvite }}</pre>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-copy" @click="copiar(linkConvite)">Copiar link</UButton>
          </div>
        </div>
        <div class="convite-historico">
          <div class="painel-cabecalho">
            <h3>Convites emitidos</h3>
            <span v-if="convites" class="texto-meta">{{ linhasConvite.length }} {{ linhasConvite.length === 1 ? 'convite' : 'convites' }}</span>
          </div>
          <div v-if="erroCarregarConvites" class="painel-corpo">
            <p class="ajuda negativo" role="alert">Não foi possível carregar todos os convites.</p>
            <button type="button" class="link-texto" @click="carregarConvites">Tentar novamente</button>
          </div>
          <div v-if="!convites && !erroCarregarConvites" class="linha-carregando" role="status">Carregando convites…</div>
          <div v-else-if="convites && !linhasConvite.length" class="estado-vazio">
            <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-mail" /></span>
            <h3>Nenhum convite emitido</h3>
            <p>Os convites gerados acima aparecem aqui, com validade e situação de cada acesso.</p>
          </div>
          <div v-else-if="linhasConvite.length" class="tabela-envoltorio">
            <table class="tabela-dados tabela-responsiva" role="table" aria-label="Convites emitidos">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Convidado</th>
                  <th scope="col" role="columnheader">Tipo de acesso</th>
                  <th scope="col" role="columnheader">Validade</th>
                  <th scope="col" role="columnheader">Status</th>
                  <th scope="col" role="columnheader"><span class="sr-only">Ações do convite</span></th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                <tr v-for="convite in linhasConvite" :key="convite.id" role="row">
                  <td role="cell" class="tabela-identidade tabela-nome">
                    <strong>{{ convite.nome ?? convite.email }}</strong>
                    <span v-if="convite.nome && convite.email" class="texto-meta block">{{ convite.email }}</span>
                  </td>
                  <td role="cell" data-rotulo="Tipo de acesso">{{ convite.papel === 'orientador' ? 'Orientador' : 'Avaliador' }}</td>
                  <td role="cell" class="suave" data-rotulo="Validade">{{ formatarDataHora(convite.expiraEm) }}</td>
                  <td role="cell" class="celula-principal"><span class="selo-status" :class="convite.situacao.classe">{{ convite.situacao.rotulo }}</span></td>
                  <td role="cell" class="tabela-acao alinhar-direita">
                    <UButton v-if="!convite.revogadoEm" color="error" variant="ghost" size="xs" :disabled="conviteOcupado" @click="alvoRevogacao = convite">Revogar</UButton>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="conexao" class="painel">
        <div class="painel-cabecalho">
          <h2>Binance Spot Demo</h2>
          <span class="selo-status" :class="estado.configuracoes.credenciaisProntas ? 'positivo' : 'alerta'">
            <span class="ponto-status" aria-hidden="true" />{{ estado.configuracoes.credenciaisProntas ? 'Chaves configuradas' : 'Aguardando chaves' }}
          </span>
        </div>
        <div class="painel-corpo configuracoes-secao">
          <p class="ajuda">Crie uma chave na área de <a href="https://demo.binance.com/en/my/settings/api-management" target="_blank" rel="noopener noreferrer">API da Binance Demo</a>, com leitura e negociação Spot. Cadastre as variáveis abaixo no projeto da Vercel e faça um novo deploy.</p>
          <pre class="bloco-codigo">{{ instrucoesAmbiente }}</pre>
          <p class="ajuda">As credenciais da conta Demo ficam no servidor, em variáveis de ambiente.</p>
          <div class="configuracoes-acoes">
            <UButton :to="ambienteVercel" target="_blank" rel="noopener noreferrer" color="neutral" variant="outline" size="sm" trailing-icon="i-lucide-external-link">Variáveis na Vercel</UButton>
            <UButton color="primary" variant="soft" size="sm" :loading="operacao === 'conexao'" :disabled="Boolean(operacao) || !estado.configuracoes.credenciaisProntas" icon="i-lucide-plug" @click="conectar">Validar conexão</UButton>
          </div>
          <div v-if="conexao">
            <p class="info-compacta" role="status"><UIcon name="i-lucide-circle-check" aria-hidden="true" />Conta Demo validada · Permissão Spot {{ conexao.podeOperar ? 'ativa' : 'indisponível' }}</p>
            <dl class="detalhe-lista mt-3">
              <div v-for="saldo in conexao.saldos.slice(0, 12)" :key="saldo.asset" class="detalhe-linha"><dt>{{ saldo.asset }}</dt><dd>{{ formatarDinheiro(saldo.free, 6) }} <small class="suave">disponível</small></dd></div>
            </dl>
          </div>
        </div>
      </section>

      <section id="execucao" class="painel">
        <div class="painel-cabecalho">
          <h2>Controle de execução</h2>
          <span class="selo-status" :class="estado.configuracoes.envioHabilitado ? 'positivo' : 'alerta'">
            <span class="ponto-status" aria-hidden="true" />{{ estado.configuracoes.envioHabilitado ? 'Envios habilitados' : 'Envios suspensos' }}
          </span>
        </div>
        <div class="painel-corpo configuracoes-secao">
          <p class="ajuda">O controle geral permite ou suspende novos envios para a Binance Demo. Cada experimento mantém seu orçamento e suas regras.</p>
          <dl class="detalhe-lista">
            <div class="detalhe-linha"><dt>Ambiente</dt><dd>Binance Spot Demo</dd></div>
            <div class="detalhe-linha"><dt>Envio permitido pelo ambiente</dt><dd>{{ estado.configuracoes.ambientePermiteEnvio ? 'Sim' : 'Aguardando configuração' }}</dd></div>
            <div class="detalhe-linha"><dt>Último processamento</dt><dd>{{ formatarDataHora(estado.configuracoes.trabalhadorEm) }}</dd></div>
          </dl>
          <div class="configuracoes-acoes">
            <UButton v-if="estado.configuracoes.envioHabilitado" color="error" variant="soft" icon="i-lucide-octagon-pause" :loading="operacao === 'configuracoes'" :disabled="Boolean(operacao)" @click="definirHabilitado(false)">Suspender envios</UButton>
            <UButton v-else :disabled="Boolean(operacao) || !estado.configuracoes.credenciaisProntas || !estado.configuracoes.ambientePermiteEnvio" icon="i-lucide-play" @click="confirmarHabilitar = true">Habilitar ordens demo</UButton>
            <UButton color="neutral" variant="outline" :loading="operacao === 'trabalhador'" :disabled="Boolean(operacao)" icon="i-lucide-refresh-cw" @click="executar">Processar agora</UButton>
          </div>
          <p v-if="estado.configuracoes.erroTrabalhador" class="info-compacta aviso-erro" role="alert">{{ estado.configuracoes.erroTrabalhador }}</p>
          <p class="info-compacta"><UIcon name="i-lucide-info" aria-hidden="true" /><span>Pausar entradas em um experimento mantém as saídas pelas regras. Suspender o controle geral interrompe compras e vendas novas.</span></p>
        </div>
      </section>

      <section id="agendamento" class="painel">
        <div class="painel-cabecalho"><h2>Agendamento gratuito</h2><span class="texto-meta">A cada 15 min</span></div>
        <div class="painel-corpo configuracoes-secao">
          <p class="ajuda">Configure uma tarefa no <a href="https://console.cron-job.org/" target="_blank" rel="noopener noreferrer">cron-job.org</a> para processar os experimentos com a página fechada. O cron nativo da Vercel Hobby é diário.</p>
          <ol class="passos-configuracao">
            <li>Use o método POST para a URL da configuração privada.</li>
            <li>Execute nos minutos 01, 16, 31 e 46 de cada hora, em UTC.</li>
            <li>Adicione o cabeçalho Authorization gerado para o projeto.</li>
          </ol>
          <div v-if="!agendamento">
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-key-round" :loading="carregandoAgendamento" @click="mostrarAgendador">Exibir configuração privada</UButton>
          </div>
          <template v-else>
            <pre class="bloco-codigo">{{ instrucoesAgendamento }}</pre>
            <div class="configuracoes-acoes">
              <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-copy" @click="copiar(agendamento.autorizacao)">Copiar Authorization</UButton>
              <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-eye-off" @click="agendamento = null">Ocultar</UButton>
            </div>
            <p class="ajuda">Este cabeçalho autoriza o processamento. Compartilhe-o somente com o serviço de agendamento.</p>
          </template>
        </div>
      </section>

      <section id="armazenamento" class="painel">
        <div class="painel-cabecalho">
          <h2>Neon Free</h2>
          <span class="selo-status" :class="situacaoArmazenamento === 'pronto' ? 'positivo' : 'alerta'">
            <span class="ponto-status" aria-hidden="true" />{{ situacaoArmazenamento === 'pronto' ? 'Banco conectado' : situacaoArmazenamento === 'erro' ? 'Uso indisponível' : 'Verificando' }}
          </span>
        </div>
        <div class="painel-corpo configuracoes-secao">
          <div v-if="armazenamento">
            <div class="detalhe-linha"><span>Armazenamento utilizado</span><strong>{{ formatarDinheiro(armazenamento.bytes / 1024 / 1024) }} MB</strong></div>
            <meter class="medidor-armazenamento" min="0" :max="armazenamento.limiteGratuitoBytes" :value="armazenamento.bytes" aria-label="Armazenamento utilizado no Neon" />
          </div>
          <div v-if="situacaoArmazenamento === 'erro'">
            <p class="ajuda negativo" role="alert">Não foi possível consultar o armazenamento.</p>
            <button type="button" class="link-texto" @click="carregarArmazenamento">Tentar novamente</button>
          </div>
          <p class="ajuda">Plano gratuito com 1 GB por projeto e 100 CU-h de compute por mês. A suspensão automática e o processamento em lotes reduzem o tempo ativo do banco.</p>
          <dl class="detalhe-lista">
            <div class="detalhe-linha"><dt>Experimentos demo</dt><dd>Até 5 abertos</dd></div>
            <div class="detalhe-linha"><dt>Backtests</dt><dd>1 em processamento por vez</dd></div>
            <div class="detalhe-linha"><dt>Cache de mercado</dt><dd>7 dias de retenção</dd></div>
          </dl>
          <p class="ajuda">Ao atingir as cotas gratuitas, o serviço pode suspender o processamento. Resultados e operações permanecem no banco. Nenhum upgrade é feito pelo aplicativo.</p>
          <a href="https://console.neon.tech/" target="_blank" rel="noopener noreferrer" class="link-texto">Consultar uso no Neon <UIcon name="i-lucide-external-link" aria-hidden="true" /></a>
        </div>
      </section>
    </div>
  </div>

  <DialogoConfirmacao
    :aberto="confirmarHabilitar"
    :ocupado="operacao === 'configuracoes'"
    titulo="Habilitar o envio de ordens demo?"
    descricao="Experimentos ativos poderão enviar compras e vendas à Binance Spot Demo. O saldo virtual da conta será usado conforme o orçamento reservado para cada teste."
    rotulo-confirmar="Habilitar ordens demo"
    @fechar="confirmarHabilitar = false"
    @confirmar="definirHabilitado(true)"
  />
  <DialogoConfirmacao
    :aberto="Boolean(alvoRevogacao)"
    :ocupado="conviteOcupado"
    perigo
    titulo="Revogar este convite?"
    :descricao="`O acesso de ${alvoRevogacao?.nome ?? 'esta pessoa'} ao laboratório será encerrado.`"
    rotulo-confirmar="Revogar convite"
    @fechar="alvoRevogacao = null"
    @confirmar="revogar"
  />
</template>

<style scoped>
.configuracoes-conteudo { grid-column: 1; grid-row: 1; }
/* Silhueta da página enquanto os dados chegam: a coluna dos painéis, sem o índice lateral. */
.configuracoes-esqueleto { max-width: calc(100% - 13rem - var(--espaco-secao)); }
@media (max-width: 48rem) { .configuracoes-esqueleto { max-width: none; } }
.configuracoes-secao { display: grid; gap: .9rem; }
.configuracoes-secao .ajuda a { color: var(--destaque); text-decoration: underline; text-underline-offset: .18em; }
.configuracoes-secao p + p { margin-top: 0; }
.configuracoes-secao > .link-texto { justify-self: start; }
.configuracoes-acoes { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.convite-email, .convite-enviar { grid-column: 1 / -1; }
.convite-link { display: grid; justify-items: start; gap: .65rem; padding-top: 1rem; margin-top: 1.25rem; border-top: 1px solid var(--linha); }
.convite-link pre { width: 100%; }
.convite-historico { border-top: 1px solid var(--linha); }
.passos-configuracao { padding-inline-start: 1.25rem; color: var(--suave); font-size: .875rem; list-style: decimal; }
.passos-configuracao li + li { margin-top: .4rem; }
.medidor-armazenamento { display: block; width: 100%; height: .8rem; accent-color: var(--destaque); }
.medidor-armazenamento::-webkit-meter-bar { background: var(--campo); border: 1px solid var(--linha); }
.medidor-armazenamento::-webkit-meter-optimum-value { background: var(--destaque); }
@media (max-width: 48rem) { .configuracoes-conteudo { grid-row: 2; } }
</style>
