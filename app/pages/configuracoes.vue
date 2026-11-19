<script setup lang="ts">
import type { InviteRole, LabInvite } from '#shared/types/api'
import { dateTime, money } from '../utils/format'
const { state, isAdmin, api, refresh } = useLab(), toast = useToast()
const busy = ref(false), connection = ref<{ canTrade: boolean; balances: { asset: string; free: string; locked: string }[] } | null>(null)
const storage = ref<{ bytes: number; freeLimitBytes: number } | null>(null)
const invitations = ref<LabInvite[]>([])
const inviteForm = reactive({ name: '', email: '', role: 'advisor' as InviteRole, days: 7 })
const inviteBusy = ref(false), inviteLink = ref(''), confirmEnable = ref(false)
const cron = ref<{ url: string; authorization: string; schedule: string; timezone: string; method: string } | null>(null)
const vercelEnv = 'https://vercel.com/matheus-sperlings-projects/tcc-projeto/settings/environment-variables'
const envInstructions = ['BINANCE_DEMO_API_KEY', 'BINANCE_DEMO_API_SECRET', 'ALLOW_DEMO_TRADING=true'].join('\n')
const cronInstructions = computed(() => cron.value ? [`POST ${cron.value.url}`, `Cron: ${cron.value.schedule}`, 'Fuso: UTC', `Authorization: ${cron.value.authorization}`].join('\n') : '')
let loaded = false
async function load() { [storage.value, invitations.value] = await Promise.all([api<typeof storage.value>('storage'), api<typeof invitations.value>('invites')]) }
watchEffect(() => { if (isAdmin.value && !loaded) { loaded = true; void load().catch(() => { /* API helper reports the cause. */ }) } })
async function connect() { busy.value = true; try { connection.value = await api('connection', {}); toast.add({ title: 'Conexão Binance Demo validada', color: 'success' }); await refresh() } catch { /* API helper reports the cause. */ } finally { busy.value = false } }
async function setEnabled(enabled: boolean) { busy.value = true; try { await api('settings', { tradingEnabled: enabled }); confirmEnable.value = false; await refresh() } catch { /* Keep state unchanged on failure. */ } finally { busy.value = false } }
async function run() { busy.value = true; try { await api('worker', {}); toast.add({ title: 'Processamento solicitado', description: 'O painel será atualizado quando os dados forem confirmados.', color: 'success' }); await refresh() } finally { busy.value = false } }
async function invite() {
  inviteBusy.value = true
  inviteLink.value = ''
  try {
    const { path } = await api<{ path: string }>('invites', { ...inviteForm })
    inviteLink.value = window.location.origin + path
    inviteForm.name = ''
    inviteForm.email = ''
    await load()
  } catch { /* API helper reports the cause. */ }
  finally { inviteBusy.value = false }
}
async function revoke(id: string) { await api(`invites/${id}/revoke`, {}); await load() }
function inviteStatus(invitation: LabInvite) {
  if (invitation.revokedAt) return 'Revogado'
  if (Date.parse(invitation.expiresAt) <= Date.now()) return 'Expirado'
  return invitation.redeemedAt ? 'Ativo' : 'Aguardando acesso'
}
async function copy(text: string) { try { await navigator.clipboard.writeText(text); toast.add({ title: 'Copiado para a área de transferência', color: 'success' }) } catch { toast.add({ title: 'Selecione e copie o conteúdo manualmente', color: 'warning' }) } }
async function showScheduler() { cron.value = await api('scheduler') }
</script>
<template>
  <div class="page-heading"><h1>Configurações</h1></div>
  <div v-if="state && !isAdmin" class="notice error-notice">Seu acesso é de leitura. As configurações ficam disponíveis ao administrador.</div>
  <template v-if="isAdmin">
    <GoogleProfileSettings />
    <section class="panel mb-6">
      <div class="panel-header"><h2>Orientadores e avaliadores</h2></div>
      <div class="panel-body">
        <p class="helper mb-5">Convide um professor para acompanhar a pesquisa com acesso de leitura.</p>
        <form class="invite-form" @submit.prevent="invite">
          <div>
            <label for="invite-name">Nome</label>
            <input id="invite-name" v-model="inviteForm.name" minlength="2" maxlength="80" required />
          </div>
          <div>
            <label for="invite-email">E-mail da Conta do Google</label>
            <input id="invite-email" v-model="inviteForm.email" type="email" maxlength="320" required />
          </div>
          <div>
            <label for="invite-role">Tipo de acesso</label>
            <select id="invite-role" v-model="inviteForm.role">
              <option value="advisor">Orientador</option>
              <option value="viewer">Avaliador</option>
            </select>
          </div>
          <div>
            <label for="invite-days">Validade</label>
            <select id="invite-days" v-model.number="inviteForm.days">
              <option :value="7">7 dias</option>
              <option :value="14">14 dias</option>
              <option :value="30">30 dias</option>
            </select>
          </div>
          <UButton type="submit" :loading="inviteBusy" icon="i-lucide-link" class="self-end min-h-12">Gerar convite</UButton>
        </form>
        <div v-if="inviteLink" class="mt-5 grid gap-3">
          <p role="status" class="helper">Envie o link abaixo ao e-mail indicado. A pessoa pode ativá-lo uma vez e depois entrar pelo botão do Google.</p>
          <div class="small-info flex-wrap">
            <span class="break-all">{{ inviteLink }}</span>
            <button type="button" class="text-link" @click="copy(inviteLink)">Copiar link<UIcon name="i-lucide-copy" /></button>
          </div>
        </div>
      </div>
      <div v-if="invitations.length" class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Convidado</th><th>Tipo de acesso</th><th>Validade</th><th>Status</th><th /></tr></thead>
          <tbody>
            <tr v-for="invitation in invitations" :key="invitation.id">
              <td>
                <div class="invite-identity">
                  <strong>{{ invitation.name }}</strong>
                  <span v-if="invitation.email" class="helper">{{ invitation.email }}</span>
                </div>
              </td>
              <td>{{ invitation.role === 'advisor' ? 'Orientador' : 'Avaliador' }}</td>
              <td class="muted">{{ dateTime(invitation.expiresAt) }}</td>
              <td><span class="tag">{{ inviteStatus(invitation) }}</span></td>
              <td class="align-right"><UButton v-if="!invitation.revokedAt" color="error" variant="ghost" size="xs" @click="revoke(invitation.id)">Revogar</UButton></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <div class="settings-grid">
      <section class="panel"><div class="panel-header"><h2>Binance Spot Demo</h2><span class="status-badge" :class="state?.settings.credentialsReady ? 'positive' : 'warning'"><span class="status-dot" />{{ state?.settings.credentialsReady ? 'Chaves configuradas' : 'Aguardando chaves' }}</span></div><div class="panel-body"><p class="helper">Crie uma chave na área de <a href="https://demo.binance.com/en/my/settings/api-management" target="_blank" rel="noopener noreferrer" class="text-link">API da Binance Demo</a>, com leitura e negociação Spot. Cadastre estas variáveis no projeto da Vercel:</p><pre class="code-block">{{ envInstructions }}</pre><p class="helper">Use as credenciais da conta Demo. As chaves ficam no servidor, em variáveis de ambiente. Após alterar as variáveis, faça um novo deploy pela Vercel.</p><div class="flex gap-3 mt-5 flex-wrap"><a :href="vercelEnv" target="_blank" rel="noopener noreferrer"><UButton color="neutral" variant="outline" size="sm" trailing-icon="i-lucide-external-link">Variáveis na Vercel</UButton></a><UButton color="primary" variant="soft" size="sm" :loading="busy" :disabled="!state?.settings.credentialsReady" icon="i-lucide-plug" @click="connect">Validar conexão</UButton></div><div v-if="connection" class="mt-5"><div class="notice !mb-2"><UIcon name="i-lucide-circle-check" />Conta Demo validada · Permissão Spot ativa</div><div v-for="balance in connection.balances.slice(0, 12)" :key="balance.asset" class="detail-row"><span>{{ balance.asset }}</span><span>{{ money(balance.free, 6) }} <small class="muted">disponível</small></span></div></div></div></section>
      <section class="panel"><div class="panel-header"><h2>Controle de execução</h2><StatusBadge :status="state?.settings.tradingEnabled ? 'active' : 'paused'" /></div><div class="panel-body"><p class="helper">O controle geral permite ou suspende novos envios para a Binance Demo. Cada experimento mantém seu orçamento e suas regras.</p><div class="detail-row mt-5"><span>Ambiente</span><span class="positive">Binance Spot Demo</span></div><div class="detail-row"><span>Envio permitido pelo ambiente</span><span>{{ state?.settings.environmentAllowsTrading ? 'Sim' : 'Aguardando configuração' }}</span></div><div class="detail-row"><span>Último processamento</span><span>{{ dateTime(state?.settings.lastWorkerAt) }}</span></div><div class="flex gap-3 flex-wrap mt-6"><UButton v-if="state?.settings.tradingEnabled" color="error" variant="soft" icon="i-lucide-octagon-pause" :loading="busy" @click="setEnabled(false)">Suspender envios</UButton><UButton v-else :disabled="!state?.settings.credentialsReady || !state.settings.environmentAllowsTrading" icon="i-lucide-play" @click="confirmEnable = true">Habilitar ordens demo</UButton><UButton color="neutral" variant="outline" :loading="busy" icon="i-lucide-refresh-cw" @click="run">Processar agora</UButton></div><div v-if="state?.settings.lastWorkerError" class="notice error-notice mt-5 !mb-0">{{ state.settings.lastWorkerError }}</div><div class="small-info mt-6"><UIcon name="i-lucide-info" class="shrink-0 mt-1" /><span>Nos experimentos, “pausar entradas” mantém as saídas pelas regras. O controle geral suspende todos os novos envios, incluindo vendas.</span></div></div></section>
      <section class="panel"><div class="panel-header"><h2>Agendamento gratuito</h2><span class="tag">A CADA 15 MIN</span></div><div class="panel-body"><p class="helper">Configure uma tarefa no <a href="https://console.cron-job.org/" target="_blank" rel="noopener noreferrer" class="text-link">cron-job.org</a> para o sistema processar os experimentos com a página fechada. O cron nativo da Vercel Hobby é diário.</p><ol class="setup-steps"><li>Use o método POST para a URL abaixo.</li><li>Execute nos minutos 01, 16, 31 e 46 de cada hora, em UTC.</li><li>Adicione o cabeçalho Authorization gerado para seu projeto.</li></ol><UButton v-if="!cron" color="neutral" variant="outline" size="sm" icon="i-lucide-key-round" @click="showScheduler">Exibir configuração privada</UButton><template v-else><pre class="code-block">{{ cronInstructions }}</pre><UButton color="neutral" variant="outline" size="sm" icon="i-lucide-copy" @click="copy(cron.authorization)">Copiar valor de Authorization</UButton><p class="helper mt-3">Este cabeçalho autoriza o processamento. Compartilhe-o somente com o serviço de agendamento.</p></template></div></section>
      <section class="panel"><div class="panel-header"><h2>Neon Free</h2><span class="status-badge" :class="storage ? 'positive' : 'warning'"><span class="status-dot" />{{ storage ? 'Banco conectado' : 'Verificando' }}</span></div><div class="panel-body"><div class="detail-row"><span>Armazenamento utilizado</span><strong>{{ storage ? money(storage.bytes / 1024 / 1024) + ' MB' : '—' }}</strong></div><div class="storage-meter mt-3"><i :style="{ width: `${Math.min(100, (storage?.bytes ?? 0) / (storage?.freeLimitBytes ?? 1) * 100)}%` }" /></div><p class="helper mt-4">Plano gratuito com 1 GB por projeto e 100 CU-h de compute por mês. A suspensão automática e o processamento em lotes reduzem o tempo ativo do banco.</p><div class="detail-row mt-4"><span>Experimentos demo</span><span>Até 5 abertos</span></div><div class="detail-row"><span>Backtests</span><span>1 em processamento por vez</span></div><div class="detail-row"><span>Cache de mercado</span><span>7 dias de retenção</span></div><p class="helper mt-4">Ao atingir as cotas gratuitas, o serviço pode suspender o processamento. Resultados e operações permanecem no banco. Nenhum upgrade é feito pelo aplicativo.</p><a href="https://console.neon.tech/" target="_blank" rel="noopener noreferrer" class="text-link mt-5">Consultar uso no Neon<UIcon name="i-lucide-external-link" /></a></div></section>
    </div>
  </template>
  <ConfirmDialog :open="confirmEnable" :busy="busy" title="Habilitar o envio de ordens demo?" description="Experimentos ativos poderão enviar compras e vendas à Binance Spot Demo. O saldo virtual da conta será usado conforme o orçamento reservado para cada teste." confirm-label="Habilitar ordens demo" @close="confirmEnable = false" @confirm="setEnabled(true)" />
</template>
<style scoped>
.settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; }
.setup-steps { list-style: decimal; padding-left: 20px; font-size: 0.875rem; line-height: 1.9; color: #8a9bb3; margin: 18px 0; }
.setup-steps li { margin: 8px 0; }
.storage-meter { height: 6px; border-radius: 3px; background: #283245; overflow: hidden; }
.storage-meter i { display: block; height: 100%; background: #b6e66a; }
.invite-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.invite-form button { justify-self: start; }
.invite-identity { display: grid; gap: 4px; }
@media (min-width: 1240px) { .invite-form { grid-template-columns: 1fr 1.4fr 1fr .75fr auto; } }
@media (max-width: 1000px) { .settings-grid { grid-template-columns: 1fr; } }
@media (max-width: 600px) { .invite-form { grid-template-columns: 1fr; } }
</style>
