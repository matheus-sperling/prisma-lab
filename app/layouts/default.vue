<script setup lang="ts">
import { MENU_HOLD_MS } from '~/utils/press'

const { state, loading, error, refresh } = useLab()
const market = useMarket()
const { clear } = useUserSession()
const route = useRoute()
const sidebarOpen = ref(false)
const groups = NAV_GROUPS
useSurfaceLight()
const pageTitle = computed(() => navSection(route.path).label || 'Prisma Lab')
useHead({ title: () => `${pageTitle.value} · Prisma Lab` })

const statusLabel = computed(() => ({
  live: 'Mercado conectado',
  connecting: 'Conectando',
  reconnecting: 'Reconectando',
  offline: 'Mercado desconectado',
})[market.status.value])
// No celular a pílula mostra só o essencial; o texto completo fica no title.
const statusShort = computed(() => ({
  live: 'Ao vivo',
  connecting: 'Conectando',
  reconnecting: 'Reconectando',
  offline: 'Offline',
})[market.status.value])
const updatedFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const updatedAt = computed(() => market.lastMessage.value ? updatedFormat.format(market.lastMessage.value) : '')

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
  clearTimeout(closeTimer)
  docked?.removeEventListener('change', syncMenu)
  market.stop()
})
// Toque num item do menu do celular: o menu espera a luz e o traço prisma do item aparecerem e só
// então desliza para fora. A coreografia lê `menu-closes-at` para a página nova entrar logo depois.
const menuClosesAt = useState('menu-closes-at', () => 0)
let closeTimer: ReturnType<typeof setTimeout> | undefined
const SLIDE_OUT_MS = 240
function closeMenuAfterTap() {
  if (!sidebarOpen.value || closeTimer) return
  const hold = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : MENU_HOLD_MS
  menuClosesAt.value = performance.now() + hold + SLIDE_OUT_MS
  closeTimer = setTimeout(() => {
    closeTimer = undefined
    sidebarOpen.value = false
  }, hold)
}
// Outras navegações (voltar do navegador) fecham na hora; a do toque já tem hora marcada.
watch(() => route.path, () => { if (!closeTimer) sidebarOpen.value = false })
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
          <!-- Gaveta do vaul: arrastar para a esquerda fecha, acompanhando o dedo. -->
          <UDrawer
            v-model:open="sidebarOpen"
            direction="left"
            title="Menu do laboratório"
            close
            :handle="false"
            prevent-scroll-restoration
            :ui="{
              // Abre no tempo do vaul e fecha em 240 ms: quem fecha já terminou.
              content: 'w-[min(19rem,calc(100vw-2rem))] rounded-none data-[state=closed]:[animation-duration:240ms]! motion-reduce:animate-none!',
              container: 'gap-0 p-0',
              body: 'flex flex-col p-0',
              // O título fica só para leitores de tela: a marca já abre o menu; o X alinha com ela.
              header: 'absolute top-[calc(env(safe-area-inset-top)+1.5rem)] end-3 z-10 min-h-0 gap-0',
              wrapper: 'sr-only',
              overlay: 'bg-black/70 motion-reduce:animate-none!',
            }"
          >
            <button type="button" class="icon-button" aria-label="Abrir navegação">
              <UIcon name="i-lucide-menu" aria-hidden="true" />
            </button>
            <template #body>
              <LabNavigation :groups="groups" @navigate="closeMenuAfterTap" @logout="logout" />
            </template>
          </UDrawer>
          <LabBrand to="/" />
        </div>
        <div class="environment-label">
          <UIcon name="i-lucide-flask-conical" aria-hidden="true" />
          <strong>Binance Spot Demo</strong>
          <span>Saldo virtual</span>
        </div>
        <div class="topbar-group">
          <span v-if="updatedAt && market.status.value === 'live'" class="market-updated" title="Última cotação recebida (horário de Cuiabá)">{{ updatedAt }}</span>
          <span
            class="market-status"
            :class="{ connected: market.status.value === 'live', offline: market.status.value === 'offline' }"
            role="status"
            :title="statusLabel"
          ><span class="status-dot" aria-hidden="true" /><span class="status-long">{{ statusLabel }}</span><span class="status-short">{{ statusShort }}</span></span>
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
.status-short { display: none; }
@media (max-width: 35rem) {
  .status-long { display: none; }
  .status-short { display: inline; }
}
</style>
