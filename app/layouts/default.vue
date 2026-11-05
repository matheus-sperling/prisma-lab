<script setup lang="ts">
const { state, loading, error, refresh } = useLab()
const market = useMarket()
const { user, clear } = useUserSession()
const route = useRoute()
const sidebarOpen = ref(false)
const links = [
  { to: '/', label: 'Visão geral', icon: 'i-lucide-layout-dashboard' },
  { to: '/mercado', label: 'Mercado ao vivo', icon: 'i-lucide-chart-candlestick' },
  { to: '/carteira', label: 'Carteira de pesquisa', icon: 'i-lucide-layers' },
  { to: '/estrategias', label: 'Estratégias', icon: 'i-lucide-workflow' },
  { to: '/backtests', label: 'Testes históricos', icon: 'i-lucide-flask-conical' },
  { to: '/operacoes', label: 'Operações demo', icon: 'i-lucide-arrow-left-right' },
  { to: '/metodologia', label: 'Metodologia', icon: 'i-lucide-book-open' },
]
const activeLabel = computed(() => [...links, { to: '/configuracoes', label: 'Configurações' }].find(link => link.to === route.path)?.label ?? 'Laboratório')
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { void refresh(); market.start(); timer = setInterval(() => { if (document.visibilityState === 'visible' && (state.value?.experiments.some(row => ['active', 'closing'].includes(row.experiment.status)) || state.value?.backtests.some(job => ['queued', 'running'].includes(job.status)))) void refresh() }, 15000) })
onBeforeUnmount(() => { clearInterval(timer); market.stop() })
watch(() => route.path, () => { sidebarOpen.value = false })
async function logout() { await clear(); state.value = null; await navigateTo('/login') }
</script>
<template>
  <div class="app-shell">
    <div v-if="sidebarOpen" class="sidebar-scrim" @click="sidebarOpen = false" />
    <aside class="sidebar" :class="{ 'is-open': sidebarOpen }">
      <NuxtLink to="/" class="brand"><span class="brand-mark"><UIcon name="i-lucide-triangle" /></span><span>prisma<span class="brand-light">lab</span><small>CRYPTO RESEARCH</small></span></NuxtLink>
      <div class="workspace-label">WORKSPACE <span>TCC / 2026</span></div>
      <nav class="nav-list" aria-label="Navegação principal"><NuxtLink v-for="link in links" :key="link.to" :to="link.to" :class="{ selected: route.path === link.to }"><UIcon :name="link.icon" /><span>{{ link.label }}</span><span v-if="link.to === '/carteira'" class="nav-count">40</span><span v-if="link.to === '/mercado'" class="nav-live" /></NuxtLink></nav>
      <div class="sidebar-bottom">
        <div class="environment-card"><div class="flex items-center gap-2"><span class="status-dot positive" /><strong>Ambiente de pesquisa</strong></div><p>Binance Spot Demo</p><span>Operações com saldo virtual</span></div>
        <NuxtLink v-if="user?.role === 'admin'" to="/configuracoes" class="settings-link" :class="{ selected: route.path === '/configuracoes' }"><UIcon name="i-lucide-settings-2" />Configurações</NuxtLink>
        <div class="user-row"><UserAvatar :name="user?.name" :avatar-url="user?.avatarUrl" /><div class="user-details"><strong :title="user?.name">{{ user?.name }}</strong><small>{{ user?.role === 'admin' ? 'Administrador' : 'Avaliador · leitura' }}</small><NuxtLink v-if="user?.role === 'admin' && !user.googleConnected" to="/configuracoes#perfil" class="user-profile-link">Conectar Google</NuxtLink></div><button class="icon-button ml-auto shrink-0" aria-label="Sair" @click="logout"><UIcon name="i-lucide-log-out" /></button></div>
      </div>
    </aside>
    <div class="main-shell">
      <header class="topbar"><div class="flex items-center gap-3"><button class="icon-button mobile-menu" aria-label="Abrir navegação" @click="sidebarOpen = !sidebarOpen"><UIcon name="i-lucide-menu" /></button><span class="breadcrumb-root">Laboratório</span><UIcon name="i-lucide-chevron-right" class="breadcrumb-chevron" /><span>{{ activeLabel }}</span></div><div class="flex items-center gap-4"><span class="live-pill" :class="{ connected: market.status.value === 'live' }"><span class="status-dot" />{{ market.status.value === 'live' ? 'Binance conectada' : market.status.value === 'reconnecting' ? 'Reconectando' : 'Conectando mercado' }}</span><button class="icon-button" aria-label="Atualizar dados do laboratório" :disabled="loading" @click="refresh"><UIcon name="i-lucide-refresh-cw" :class="{ 'animate-spin': loading }" /></button></div></header>
      <main class="page-content"><div v-if="error" class="notice error-notice"><UIcon name="i-lucide-circle-alert" /><span>{{ error }}</span><button @click="refresh">Tentar novamente</button></div><slot /></main>
      <footer class="app-footer"><span><span class="status-dot positive" /> Prisma Lab · Pesquisa com dados Binance</span><span>America/Cuiaba · USDT</span></footer>
    </div>
  </div>
</template>

<style scoped>
.user-details { flex: 1; min-width: 0; }
.user-details strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.user-profile-link { display: inline-block; margin-top: 6px; color: var(--accent); font-size: 0.75rem; }
</style>
