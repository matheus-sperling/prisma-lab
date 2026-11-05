<script setup lang="ts">
const { user, fetch: refreshSession } = useUserSession()
const { refresh: refreshLab } = useLab()
const route = useRoute(), toast = useToast()
const { data: google, status, error, refresh } = useLazyFetch('/api/auth/google/status')
const busy = ref(false)
const feedback = computed(() => {
  const messages: Record<string, string> = {
    connected: 'Nome e foto do Google atualizados no seu perfil.',
    cancelled: 'Conexão cancelada. Você pode tentar novamente quando quiser.',
    unavailable: 'A conexão com o Google ainda precisa ser ativada neste ambiente.',
    error: 'Não foi possível conectar sua Conta do Google. Tente novamente.',
  }
  return typeof route.query.google === 'string' ? messages[route.query.google] : undefined
})
async function disconnect() {
  busy.value = true
  try {
    await $fetch('/api/auth/profile', { method: 'DELETE' })
    await refreshSession()
    await refreshLab()
    await navigateTo({ path: route.path, query: { ...route.query, google: undefined }, hash: '#perfil' }, { replace: true })
    toast.add({ title: 'Perfil do Google desconectado', color: 'success' })
  } catch (cause) { toast.add({ title: 'Não foi possível desconectar', description: apiError(cause), color: 'error' }) }
  finally { busy.value = false }
}
</script>

<template>
  <section id="perfil" class="panel mb-6 profile-panel">
    <div class="panel-header"><h2>Seu perfil</h2><span class="status-badge" :class="user?.googleConnected ? 'positive' : 'muted'"><span class="status-dot" />{{ user?.googleConnected ? 'Google conectado' : 'Perfil local' }}</span></div>
    <div class="panel-body">
      <div class="profile-summary"><UserAvatar :name="user?.name" :avatar-url="user?.avatarUrl" size="lg" /><div class="profile-details"><strong>{{ user?.name }}</strong><span v-if="user?.email">{{ user.email }}</span><span v-else>Administrador do laboratório</span></div></div>
      <p class="helper mt-4">Use o nome e a foto da sua Conta do Google no laboratório. O perfil fica salvo para os próximos acessos.</p>
      <div v-if="feedback" role="status" class="notice mt-4 !mb-0" :class="{ 'error-notice': route.query.google === 'error' || route.query.google === 'unavailable' }">{{ feedback }}</div>
      <div v-if="error" class="notice error-notice mt-4 !mb-0" role="alert"><span>Não foi possível verificar a conexão com o Google.</span><button @click="refresh()">Tentar novamente</button></div>
      <p v-else-if="status === 'success' && !google?.configured" class="helper mt-4">A conexão com o Google ainda precisa ser ativada neste ambiente.</p>
      <div class="flex flex-wrap gap-3 mt-5">
        <UButton v-if="google?.configured" to="/api/auth/google" external color="neutral" variant="outline" icon="i-lucide-link" :disabled="busy">{{ user?.googleConnected ? 'Atualizar com Google' : 'Conectar Google' }}</UButton>
        <UButton v-else color="neutral" variant="outline" icon="i-lucide-link" disabled :loading="status === 'pending'">Conectar Google</UButton>
        <UButton v-if="user?.googleConnected" color="neutral" variant="ghost" :loading="busy" @click="disconnect">Desconectar perfil</UButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.profile-panel { scroll-margin-top: 24px; }
.profile-summary { display: flex; align-items: center; gap: 14px; }
.profile-details { min-width: 0; }
.profile-details strong { display: block; overflow-wrap: anywhere; font-size: 1rem; }
.profile-details span { display: block; overflow-wrap: anywhere; margin-top: 5px; color: #7f8fa6; font-size: 0.875rem; }
</style>
