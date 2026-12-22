<script setup lang="ts">
import { MENU_WAIT_MS } from '~/utils/press'

const { state, isLoading, error, refresh } = useLab()
const market = useMarket()
const { clear } = useUserSession()
const route = useRoute()
const isMenuOpen = ref(false)
const groups = NAVIGATION_GROUPS
useSurfaceLight()
const pageTitle = computed(() => getNavigationLabel(route.path) || 'Prisma Lab')
useHead({ title: () => `${pageTitle.value} · Prisma Lab` })

const statusLabel = computed(() => ({
  live: 'Mercado conectado',
  connecting: 'Conectando',
  reconnecting: 'Reconectando',
  disconnected: 'Mercado desconectado',
})[market.status.value])
// No celular a pílula mostra só o essencial; o texto completo fica no title.
const shortStatus = computed(() => ({
  live: 'Ao vivo',
  connecting: 'Conectando',
  reconnecting: 'Reconectando',
  disconnected: 'Offline',
})[market.status.value])
const updateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const updatedAt = computed(() => market.lastMessageAt.value ? updateFormat.format(market.lastMessageAt.value) : '')

let timer: ReturnType<typeof setInterval> | undefined
let isHeld: MediaQueryList | undefined
function syncMenu() { if (isHeld?.matches) isMenuOpen.value = false }
onMounted(() => {
  void refresh()
  market.start()
  isHeld = window.matchMedia('(width > 64rem)')
  isHeld.addEventListener('change', syncMenu)
  timer = setInterval(() => {
    const isProcessing = state.value?.experiments.some(row => ['active', 'closing'].includes(row.experiment.status))
      || state.value?.backtests.some(backtest => ['queued', 'running'].includes(backtest.status))
    if (document.visibilityState === 'visible' && isProcessing) void refresh()
  }, 15000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(closeTimer)
  isHeld?.removeEventListener('change', syncMenu)
  market.stop()
})
// Toque num item do menu do celular: o menu espera a luz e o traço prisma do item aparecerem e só
// então desliza para fora. A coreografia lê `menu-closes-at` para a página nova entrar logo depois.
const menuClosesAt = useState('menu-closes-at', () => 0)
let closeTimer: ReturnType<typeof setTimeout> | undefined
const MENU_EXIT_MS = 240
function closeMenuAfterTap() {
  if (!isMenuOpen.value || closeTimer) return
  const wait = MENU_WAIT_MS
  menuClosesAt.value = performance.now() + wait + MENU_EXIT_MS
  closeTimer = setTimeout(() => {
    closeTimer = undefined
    isMenuOpen.value = false
  }, wait)
}
// Outras navegações (voltar do navegador) fecham na hora; a do toque já tem hora marcada.
watch(() => route.path, () => { if (!closeTimer) isMenuOpen.value = false })
async function signOut() {
  await clear()
  isMenuOpen.value = false
  // Sair leva ao login do fim da landing. Os dados só saem depois da troca de página: zerar antes
  // redesenhava o painel vazio ("—", "Aguardando dados…") durante a navegação.
  await navigateTo('/#porta')
  state.value = null
}
</script>

<template>
  <div class="app-shell">
    <CandleFabricBackground mode="app" />
    <a class="skip-to-content" href="#content">Ir para o conteúdo</a>
    <aside class="sidebar">
      <LabNavigation :groups="groups" @sign-out="signOut" />
    </aside>
    <div class="main-shell">
      <header class="top-bar">
        <div class="top-bar-group mobile-controls">
          <!-- Gaveta do vaul: arrastar para a esquerda fecha, acompanhando o dedo. -->
          <UDrawer
            v-model:open="isMenuOpen"
            direction="left"
            title="Menu do laboratório"
            close
            :handle="false"
            prevent-scroll-restoration
            :ui="{
              // Abre no tempo do vaul e fecha em 240 ms: quem fecha já terminou.
              content: 'w-[min(19rem,calc(100vw-2rem))] rounded-none data-[state=closed]:[animation-duration:240ms]!',
              container: 'gap-0 p-0',
              body: 'flex flex-col p-0',
              // O título fica só para leitores de tela: a marca já abre o menu; o X alinha com ela.
              header: 'absolute top-[calc(env(safe-area-inset-top)+1.5rem)] end-3 z-10 min-h-0 gap-0',
              wrapper: 'sr-only',
              overlay: 'bg-black/70',
            }">
            <button type="button" class="icon-button" aria-label="Abrir navegação">
              <UIcon name="i-lucide-menu" aria-hidden="true" />
            </button>
            <template #body>
              <LabNavigation :groups="groups" @navigate="closeMenuAfterTap" @sign-out="signOut" />
            </template>
          </UDrawer>
          <LabBrand to="/painel" />
        </div>
        <div class="environment-label">
          <UIcon name="i-lucide-flask-conical" aria-hidden="true" />
          <strong>Binance Spot Demo</strong>
          <span>Saldo virtual</span>
        </div>
        <div class="top-bar-group">
          <span v-if="updatedAt && market.status.value === 'live'" class="market-updated" title="Última cotação recebida (horário de Cuiabá)">{{ updatedAt }}</span>
          <span
            class="market-status"
            :class="{ connected: market.status.value === 'live', disconnected: market.status.value === 'disconnected' }"
            role="status"
            :title="statusLabel"><LiveSignal :key="market.symbol.value" :is-live="market.status.value === 'live'" :price="market.tickers.value[market.symbol.value]?.price" :min-interval-ms="6000" /><span class="status-long">{{ statusLabel }}</span><span class="status-short">{{ shortStatus }}</span></span>
          <button
            type="button"
            class="icon-button"
            aria-label="Atualizar dados do laboratório"
            :disabled="isLoading"
            @click="refresh"><UIcon name="i-lucide-refresh-cw" :class="{ 'animate-spin': isLoading }" aria-hidden="true" /></button>
        </div>
      </header>
      <main id="content" class="page-content" tabindex="-1">
        <div v-if="error" class="notice notice-error mb-5" role="alert">
          <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
          <span class="notice-message">{{ error }}</span>
          <button type="button" class="text-link" :disabled="isLoading" @click="refresh">Tentar novamente</button>
        </div>
        <slot />
      </main>
      <footer class="app-footer">
        <span class="inline-facts"><span>Prisma Lab</span><span>Pesquisa com dados Binance</span></span>
        <span class="inline-facts"><span>Horário de Cuiabá</span><span>USDT</span></span>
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
