<script setup lang="ts">
import type { InviteRole, LabInvite } from '#shared/types/api'
import { formatDateTime, formatMoney } from '../utils/format'

const { state, canManage, api, refresh, error } = useLab()
const toast = useToast()
const pendingAction = ref<'connection' | 'settings' | 'worker' | ''>('')
// `asset`, `free` e `locked` são campos da Binance.
const connection = ref<{ canTrade: boolean; balances: { asset: string; free: string; locked: string }[] } | null>(null)
const storage = ref<{ bytes: number; freeTierLimitBytes: number } | null>(null)
const storageStatus = ref<'loading' | 'ready' | 'error'>('loading')
const invites = ref<LabInvite[] | null>(null)
const hasInviteLoadError = ref(false)
const inviteForm = reactive({ email: '', role: 'advisor' as InviteRole, days: 7 })
const isInviteBusy = ref(false)
const inviteLink = ref('')
const revokeTarget = ref<LabInvite | null>(null)
const confirmEnable = ref(false)
const schedule = ref<{ url: string; authorization: string; schedule: string; timeZone: string; method: string } | null>(null)
const isLoadingSchedule = ref(false)
// Endereço do projeto na Vercel, que ainda se chama tcc-projeto.
const vercelEnvironment = 'https://vercel.com/matheus-sperlings-projects/tcc-projeto/settings/environment-variables'
const environmentInstructions = ['BINANCE_DEMO_API_KEY', 'BINANCE_DEMO_API_SECRET', 'ALLOW_DEMO_TRADING=true'].join('\n')
const scheduleInstructions = computed(() => schedule.value
  ? [`${schedule.value.method} ${schedule.value.url}`, `Cron: ${schedule.value.schedule}`, `Fuso: ${schedule.value.timeZone}`, `Authorization: ${schedule.value.authorization}`].join('\n')
  : '')
const sections = [
  { id: 'perfil', label: 'Conta do Google' },
  { id: 'convidados', label: 'Convidados' },
  { id: 'conexao', label: 'Binance Spot Demo' },
  { id: 'execucao', label: 'Controle de execução' },
  { id: 'agendamento', label: 'Agendamento' },
  { id: 'armazenamento', label: 'Armazenamento' },
]

// Num acesso direto a página entra mostrando só "Carregando…": quando os dados chegam, os painéis
// entram em cascata em vez de aparecer de uma vez.
const content = useTemplateRef<HTMLElement>('content')
watch(() => Boolean(state.value), async (ready, wasReady) => {
  if (!ready || wasReady) return
  await nextTick()
  revealContent(content.value)
})

async function loadStorage() {
  storageStatus.value = 'loading'
  try {
    storage.value = await api<typeof storage.value>('storage')
    storageStatus.value = 'ready'
  } catch { storageStatus.value = 'error' }
}

async function loadInvites() {
  hasInviteLoadError.value = false
  try { invites.value = await api<LabInvite[]>('invites') }
  catch { hasInviteLoadError.value = true }
}

watch(canManage, isManager => {
  if (!isManager) return
  void loadStorage()
  void loadInvites()
}, { immediate: true })

async function connect() {
  pendingAction.value = 'connection'
  try {
    connection.value = await api('connection', {})
    toast.add({ title: 'Conexão Binance Demo validada', color: 'success' })
    await refresh()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { pendingAction.value = '' }
}

async function setTradingEnabled(isEnabled: boolean) {
  pendingAction.value = 'settings'
  try {
    await api('settings', { isTradingEnabled: isEnabled })
    confirmEnable.value = false
    await refresh()
  } catch { /* O controle continua disponível para tentar de novo. */ }
  finally { pendingAction.value = '' }
}

async function run() {
  pendingAction.value = 'worker'
  try {
    await api('worker', {})
    toast.add({ title: 'Processamento solicitado', description: 'O painel será atualizado quando os dados forem confirmados.', color: 'success' })
    await refresh()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { pendingAction.value = '' }
}

async function createInvite() {
  isInviteBusy.value = true
  inviteLink.value = ''
  try {
    const { path } = await api<{ path: string }>('invites', { ...inviteForm })
    inviteLink.value = window.location.origin + path
    inviteForm.email = ''
    await loadInvites()
  } catch { /* O useLab já mostra o erro da API. */ }
  finally { isInviteBusy.value = false }
}

async function revoke() {
  if (!revokeTarget.value) return
  isInviteBusy.value = true
  try {
    await api(`invites/${revokeTarget.value.id}/revoke`, {})
    revokeTarget.value = null
    await loadInvites()
  } catch { /* O diálogo continua aberto para tentar de novo. */ }
  finally { isInviteBusy.value = false }
}

function inviteStatus(invite: LabInvite) {
  if (invite.revokedAt) return { label: 'Revogado', className: '' }
  if (Date.parse(invite.expiresAt) <= Date.now()) return { label: 'Expirado', className: 'alert' }
  return invite.redeemedAt ? { label: 'Ativo', className: 'positive' } : { label: 'Aguardando acesso', className: '' }
}
const inviteRows = computed(() => invites.value?.map(row => ({ ...row, status: inviteStatus(row) })) ?? [])

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: 'Copiado para a área de transferência', color: 'success' })
  } catch { toast.add({ title: 'Selecione e copie o conteúdo manualmente', color: 'warning' }) }
}

async function showScheduler() {
  isLoadingSchedule.value = true
  try { schedule.value = await api('scheduler') }
  catch { /* O useLab já mostra o erro da API. */ }
  finally { isLoadingSchedule.value = false }
}
</script>

<template>
  <PageTitle title="Configurações" description="Gerencie acessos, execução demo e serviços do laboratório." />
  <div v-if="!state && error" class="panel loading-line" role="status">Configurações indisponíveis.</div>
  <LoadingSkeleton v-else-if="!state" variant="cards" :quantity="2" class="settings-skeleton" label="Carregando configurações…" />
  <section v-else-if="!canManage" ref="content" class="panel empty-state">
    <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-lock-keyhole" /></span>
    <h2>Acesso de leitura</h2>
    <p>Avaliadores acompanham a pesquisa sem alterar o laboratório. Você pode consultar a carteira, os testes e as operações.</p>
    <NuxtLink to="/painel" class="text-link">Voltar para a visão geral <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink>
  </section>
  <div v-else ref="content" class="detail-layout">
    <SectionNavigation :sections="sections" />
    <div class="settings-content page-stack">
      <GoogleProfileSettings />

      <section id="convidados" class="panel">
        <div class="panel-header">
          <div><h2>Orientadores e avaliadores</h2><p>Orientadores têm acesso completo, como o administrador. Avaliadores acompanham com acesso de leitura.</p></div>
        </div>
        <div class="panel-body">
          <form class="form-grid" @submit.prevent="createInvite">
            <div class="form-group invite-email">
              <label for="invite-email-field">E-mail da Conta do Google</label>
              <input id="invite-email-field" v-model="inviteForm.email" autocomplete="off" type="email" maxlength="320" required />
              <small>O nome e a foto vêm da própria Conta do Google quando o convite for usado.</small>
            </div>
            <div class="form-group">
              <label for="invite-role">Tipo de acesso</label>
              <AppSelect id="invite-role" v-model="inviteForm.role" :options="[{ label: 'Orientador', value: 'advisor' }, { label: 'Avaliador', value: 'reviewer' }]" />
            </div>
            <div class="form-group">
              <label for="invite-days">Validade</label>
              <AppSelect id="invite-days" v-model="inviteForm.days" :options="[{ label: '7 dias', value: 7 }, { label: '14 dias', value: 14 }, { label: '30 dias', value: 30 }]" />
            </div>
            <div class="invite-send"><UButton type="submit" :loading="isInviteBusy && !revokeTarget" :disabled="isInviteBusy" icon="i-lucide-link">Gerar convite</UButton></div>
          </form>
          <div v-if="inviteLink" class="invite-link">
            <p class="help" role="status">Envie este link ao e-mail indicado. O convidado ativa o acesso uma vez e depois entra com a mesma Conta do Google.</p>
            <pre class="code-block">{{ inviteLink }}</pre>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-copy" @click="copy(inviteLink)">Copiar link</UButton>
          </div>
        </div>
        <div class="invite-history">
          <div class="panel-header">
            <h3>Convites emitidos</h3>
            <span v-if="invites" class="meta-text">{{ inviteRows.length }} {{ inviteRows.length === 1 ? 'convite' : 'convites' }}</span>
          </div>
          <div v-if="hasInviteLoadError" class="panel-body">
            <p class="help negative" role="alert">Não foi possível carregar todos os convites.</p>
            <button type="button" class="text-link" @click="loadInvites">Tentar novamente</button>
          </div>
          <div v-if="!invites && !hasInviteLoadError" class="loading-line" role="status">Carregando convites…</div>
          <div v-else-if="invites && !inviteRows.length" class="empty-state">
            <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-mail" /></span>
            <h3>Nenhum convite emitido</h3>
            <p>Os convites gerados acima aparecem aqui, com validade e situação de cada acesso.</p>
          </div>
          <div v-else-if="inviteRows.length" class="table-wrapper">
            <table class="data-table responsive-table" role="table" aria-label="Convites emitidos">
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
                <tr v-for="invite in inviteRows" :key="invite.id" role="row">
                  <td role="cell" class="table-identity table-name">
                    <strong>{{ invite.name ?? invite.email }}</strong>
                    <span v-if="invite.name && invite.email" class="meta-text block">{{ invite.email }}</span>
                  </td>
                  <td role="cell" data-label="Tipo de acesso">{{ invite.role === 'advisor' ? 'Orientador' : 'Avaliador' }}</td>
                  <td role="cell" class="muted" data-label="Validade">{{ formatDateTime(invite.expiresAt) }}</td>
                  <td role="cell" class="main-cell"><span class="status-badge" :class="invite.status.className">{{ invite.status.label }}</span></td>
                  <td role="cell" class="table-action align-right">
                    <UButton v-if="!invite.revokedAt" color="error" variant="ghost" size="xs" :disabled="isInviteBusy" @click="revokeTarget = invite">Revogar</UButton>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="conexao" class="panel">
        <div class="panel-header">
          <h2>Binance Spot Demo</h2>
          <span class="status-badge" :class="state.settings.hasDemoCredentials ? 'positive' : 'alert'">
            <span class="status-dot" aria-hidden="true" />{{ state.settings.hasDemoCredentials ? 'Chaves configuradas' : 'Aguardando chaves' }}
          </span>
        </div>
        <div class="panel-body settings-section">
          <p class="help">Crie uma chave na área de <a href="https://demo.binance.com/en/my/settings/api-management" target="_blank" rel="noopener noreferrer">API da Binance Demo</a>, com leitura e negociação Spot. Cadastre as variáveis abaixo no projeto da Vercel e faça um novo deploy.</p>
          <pre class="code-block">{{ environmentInstructions }}</pre>
          <p class="help">As credenciais da conta Demo ficam no servidor, em variáveis de ambiente.</p>
          <div class="settings-actions">
            <UButton :to="vercelEnvironment" target="_blank" rel="noopener noreferrer" color="neutral" variant="outline" size="sm" trailing-icon="i-lucide-external-link">Variáveis na Vercel</UButton>
            <UButton color="primary" variant="soft" size="sm" :loading="pendingAction === 'connection'" :disabled="Boolean(pendingAction) || !state.settings.hasDemoCredentials" icon="i-lucide-plug" @click="connect">Validar conexão</UButton>
          </div>
          <div v-if="connection">
            <p class="compact-info" role="status"><UIcon name="i-lucide-circle-check" aria-hidden="true" />Conta Demo validada · Permissão Spot {{ connection.canTrade ? 'ativa' : 'indisponível' }}</p>
            <dl class="detail-list mt-3">
              <div v-for="balance in connection.balances.slice(0, 12)" :key="balance.asset" class="detail-row"><dt>{{ balance.asset }}</dt><dd>{{ formatMoney(balance.free, 6) }} <small class="muted">disponível</small></dd></div>
            </dl>
          </div>
        </div>
      </section>

      <section id="execucao" class="panel">
        <div class="panel-header">
          <h2>Controle de execução</h2>
          <span class="status-badge" :class="state.settings.isTradingEnabled ? 'positive' : 'alert'">
            <span class="status-dot" aria-hidden="true" />{{ state.settings.isTradingEnabled ? 'Envios habilitados' : 'Envios suspensos' }}
          </span>
        </div>
        <div class="panel-body settings-section">
          <p class="help">O controle geral permite ou suspende novos envios para a Binance Demo. Cada experimento mantém seu orçamento e suas regras.</p>
          <dl class="detail-list">
            <div class="detail-row"><dt>Ambiente</dt><dd>Binance Spot Demo</dd></div>
            <div class="detail-row"><dt>Envio permitido pelo ambiente</dt><dd>{{ state.settings.isTradingAllowedHere ? 'Sim' : 'Aguardando configuração' }}</dd></div>
            <div class="detail-row"><dt>Último processamento</dt><dd>{{ formatDateTime(state.settings.lastWorkerAt) }}</dd></div>
          </dl>
          <div class="settings-actions">
            <UButton v-if="state.settings.isTradingEnabled" color="error" variant="soft" icon="i-lucide-octagon-pause" :loading="pendingAction === 'settings'" :disabled="Boolean(pendingAction)" @click="setTradingEnabled(false)">Suspender envios</UButton>
            <UButton v-else :disabled="Boolean(pendingAction) || !state.settings.hasDemoCredentials || !state.settings.isTradingAllowedHere" icon="i-lucide-play" @click="confirmEnable = true">Habilitar ordens demo</UButton>
            <UButton color="neutral" variant="outline" :loading="pendingAction === 'worker'" :disabled="Boolean(pendingAction)" icon="i-lucide-refresh-cw" @click="run">Processar agora</UButton>
          </div>
          <p v-if="state.settings.lastWorkerError" class="compact-info notice-error" role="alert">{{ state.settings.lastWorkerError }}</p>
          <p class="compact-info"><UIcon name="i-lucide-info" aria-hidden="true" /><span>Pausar entradas em um experimento mantém as saídas pelas regras. Suspender o controle geral interrompe compras e vendas novas.</span></p>
        </div>
      </section>

      <section id="agendamento" class="panel">
        <div class="panel-header"><h2>Agendamento gratuito</h2><span class="meta-text">A cada 15 min</span></div>
        <div class="panel-body settings-section">
          <p class="help">Configure uma tarefa no <a href="https://console.cron-job.org/" target="_blank" rel="noopener noreferrer">cron-job.org</a> para processar os experimentos com a página fechada. O cron nativo da Vercel Hobby é diário.</p>
          <ol class="setup-steps">
            <li>Use o método POST para a URL da configuração privada.</li>
            <li>Execute nos minutos 01, 16, 31 e 46 de cada hora, em UTC.</li>
            <li>Adicione o cabeçalho Authorization gerado para o projeto.</li>
          </ol>
          <div v-if="!schedule">
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-key-round" :loading="isLoadingSchedule" @click="showScheduler">Exibir configuração privada</UButton>
          </div>
          <template v-else>
            <pre class="code-block">{{ scheduleInstructions }}</pre>
            <div class="settings-actions">
              <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-copy" @click="copy(schedule.authorization)">Copiar Authorization</UButton>
              <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-eye-off" @click="schedule = null">Ocultar</UButton>
            </div>
            <p class="help">Este cabeçalho autoriza o processamento. Compartilhe-o somente com o serviço de agendamento.</p>
          </template>
        </div>
      </section>

      <section id="armazenamento" class="panel">
        <div class="panel-header">
          <h2>Neon Free</h2>
          <span class="status-badge" :class="storageStatus === 'ready' ? 'positive' : 'alert'">
            <span class="status-dot" aria-hidden="true" />{{ storageStatus === 'ready' ? 'Banco conectado' : storageStatus === 'error' ? 'Uso indisponível' : 'Verificando' }}
          </span>
        </div>
        <div class="panel-body settings-section">
          <div v-if="storage">
            <div class="detail-row"><span>Armazenamento utilizado</span><strong>{{ formatMoney(storage.bytes / 1024 / 1024) }} MB</strong></div>
            <meter class="storage-meter" min="0" :max="storage.freeTierLimitBytes" :value="storage.bytes" aria-label="Armazenamento utilizado no Neon" />
          </div>
          <div v-if="storageStatus === 'error'">
            <p class="help negative" role="alert">Não foi possível consultar o armazenamento.</p>
            <button type="button" class="text-link" @click="loadStorage">Tentar novamente</button>
          </div>
          <p class="help">Plano gratuito com 1 GB por projeto e 100 CU-h de compute por mês. A suspensão automática e o processamento em lotes reduzem o tempo ativo do banco.</p>
          <dl class="detail-list">
            <div class="detail-row"><dt>Experimentos demo</dt><dd>Até 5 abertos</dd></div>
            <div class="detail-row"><dt>Backtests</dt><dd>1 em processamento por vez</dd></div>
            <div class="detail-row"><dt>Cache de mercado</dt><dd>7 dias de retenção</dd></div>
          </dl>
          <p class="help">Ao atingir as cotas gratuitas, o serviço pode suspender o processamento. Resultados e operações permanecem no banco. Nenhum upgrade é feito pelo aplicativo.</p>
          <a href="https://console.neon.tech/" target="_blank" rel="noopener noreferrer" class="text-link">Consultar uso no Neon <UIcon name="i-lucide-external-link" aria-hidden="true" /></a>
        </div>
      </section>
    </div>
  </div>

  <ConfirmDialog
    :is-open="confirmEnable"
    :is-busy="pendingAction === 'settings'"
    title="Habilitar o envio de ordens demo?"
    description="Experimentos ativos poderão enviar compras e vendas à Binance Spot Demo. O saldo virtual da conta será usado conforme o orçamento reservado para cada teste."
    confirm-label="Habilitar ordens demo"
    @close="confirmEnable = false"
    @confirm="setTradingEnabled(true)" />
  <ConfirmDialog
    :is-open="Boolean(revokeTarget)"
    :is-busy="isInviteBusy"
    is-danger
    title="Revogar este convite?"
    :description="`O acesso de ${revokeTarget?.name ?? 'esta pessoa'} ao laboratório será encerrado.`"
    confirm-label="Revogar convite"
    @close="revokeTarget = null"
    @confirm="revoke" />
</template>

<style scoped>
.settings-content { grid-column: 1; grid-row: 1; }
/* Silhueta da página enquanto os dados chegam: a coluna dos painéis, sem o índice lateral. */
.settings-skeleton { max-width: calc(100% - 13rem - var(--section-gap)); }
@media (max-width: 48rem) { .settings-skeleton { max-width: none; } }
.settings-section { display: grid; gap: .9rem; }
.settings-section .help a { color: var(--accent); text-decoration: underline; text-underline-offset: .18em; }
.settings-section p + p { margin-top: 0; }
.settings-section > .text-link { justify-self: start; }
.settings-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
.invite-email, .invite-send { grid-column: 1 / -1; }
.invite-link { display: grid; justify-items: start; gap: .65rem; padding-top: 1rem; margin-top: 1.25rem; border-top: 1px solid var(--line); }
.invite-link pre { width: 100%; }
.invite-history { border-top: 1px solid var(--line); }
.setup-steps { padding-inline-start: 1.25rem; color: var(--muted); font-size: .875rem; list-style: decimal; }
.setup-steps li + li { margin-top: .4rem; }
.storage-meter { display: block; width: 100%; height: .8rem; accent-color: var(--accent); }
.storage-meter::-webkit-meter-bar { background: var(--field); border: 1px solid var(--line); }
.storage-meter::-webkit-meter-optimum-value { background: var(--accent); }
@media (max-width: 48rem) { .settings-content { grid-row: 2; } }
</style>
