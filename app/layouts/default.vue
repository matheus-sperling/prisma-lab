<script setup lang="ts">
const { state, loading, error, refresh } = useLab()
const market = useMarket()
const { clear } = useUserSession()
const route = useRoute()
const sidebarOpen = ref(false)
const groups = [
  {
    title: 'Acompanhamento',
    links: [
      { to: '/', label: 'Visão geral', icon: 'i-lucide-layout-dashboard' },
      { to: '/mercado', label: 'Mercado ao vivo', icon: 'i-lucide-chart-candlestick' },
      { to: '/operacoes', label: 'Operações demo', icon: 'i-lucide-arrow-left-right' },
    ],
  },
  {
    title: 'Pesquisa',
    links: [
      { to: '/carteira', label: 'Carteira de pesquisa', icon: 'i-lucide-layers' },
      { to: '/estrategias', label: 'Estratégias', icon: 'i-lucide-workflow' },
      { to: '/backtests', label: 'Testes históricos', icon: 'i-lucide-flask-conical' },
      { to: '/metodologia', label: 'Metodologia', icon: 'i-lucide-book-open' },
    ],
  },
]
const pageTitle = computed(() => groups.flatMap(group => group.links).find(link => link.to === route.path)?.label ?? 'Configurações')
useHead({ title: () => `${pageTitle.value} · Prisma Lab` })

const statusLabel = computed(() => ({
  live: 'Mercado conectado',
  connecting: 'Conectando',
  reconnecting: 'Reconectando',
  offline: 'Mercado desconectado',
})[market.status.value])

let timer: ReturnType<typeof setInterval> | undefined
let docked: MediaQueryList | undefined
function syncMenu() { if (docked?.matches) sidebarOpen.value = false }
onMounted(() => {
  void refresh()
  market.start()
  docked = window.matchMedia('(width > 64rem)')
  docked.addEventListener('change', syncMenu)
  timer = setInterval(() => {
    const processing = state.value?.experiments.some(row => ['active', 'closing'].includes(row.experiment.status))
      || state.value?.backtests.some(job => ['queued', 'running'].includes(job.status))
    if (document.visibilityState === 'visible' && processing) void refresh()
  }, 15000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  docked?.removeEventListener('change', syncMenu)
  market.stop()
})
watch(() => route.path, () => { sidebarOpen.value = false })
async function logout() {
  await clear()
  sidebarOpen.value = false
  state.value = null
  await navigateTo('/login')
}
</script>

<template>
  <div class="app-shell">
    <CandleFabricBackground mood="app" />
    <a class="skip-link" href="#conteudo">Ir para o conteúdo</a>
    <aside class="sidebar">
      <LabNavigation :groups="groups" @logout="logout" />
    </aside>
    <div class="main-shell">
      <header class="topbar">
        <div class="topbar-group mobile-controls">
          <USlideover
            v-model:open="sidebarOpen"
            side="left"
            title="Menu do laboratório"
            :ui="{
              content: 'w-[min(19rem,calc(100vw-2rem))] bg-[var(--sidebar)] motion-reduce:animate-none!',
              body: 'flex flex-col p-0 sm:p-0',
              header: 'min-h-0 px-4 py-3 sm:px-4',
              close: 'top-1 end-1',
              overlay: 'bg-black/70 motion-reduce:animate-none!',
            }"
          >
            <button type="button" class="icon-button" aria-label="Abrir navegação">
              <UIcon name="i-lucide-menu" aria-hidden="true" />
            </button>
            <template #body>
              <LabNavigation :groups="groups" @navigate="sidebarOpen = false" @logout="logout" />
            </template>
          </USlideover>
          <LabBrand to="/" />
        </div>
        <div class="environment-label">
          <UIcon name="i-lucide-flask-conical" aria-hidden="true" />
          <strong>Binance Spot Demo</strong>
          <span>· Saldo virtual</span>
        </div>
        <div class="topbar-group">
          <span
            class="market-status"
            :class="{ connected: market.status.value === 'live', offline: market.status.value === 'offline' }"
            role="status"
          ><span class="status-dot" aria-hidden="true" />{{ statusLabel }}</span>
          <button
            type="button"
            class="icon-button"
            aria-label="Atualizar dados do laboratório"
            :disabled="loading"
            @click="refresh"
          ><UIcon name="i-lucide-refresh-cw" :class="{ 'motion-safe:animate-spin': loading }" aria-hidden="true" /></button>
        </div>
      </header>
      <main id="conteudo" class="page-content" tabindex="-1">
        <div v-if="error" class="notice error-notice mb-5" role="alert">
          <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
          <span class="notice-message">{{ error }}</span>
          <button type="button" class="text-link" :disabled="loading" @click="refresh">Tentar novamente</button>
        </div>
        <slot />
      </main>
      <footer class="app-footer">
        <span>Prisma Lab · Pesquisa com dados Binance</span>
        <span>Horário de Cuiabá · USDT</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
@media (max-width: 23rem) {
  .market-status { white-space: normal; line-height: 1.2; }
}
</style>
