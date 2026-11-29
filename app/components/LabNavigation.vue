<script setup lang="ts">
defineProps<{
  groups: { title: string; links: { to: string; label: string; icon: string }[] }[]
}>()
defineEmits<{ navigate: []; logout: [] }>()

const { user } = useUserSession()
const roleLabel = computed(() => {
  if (user.value?.role === 'admin') return 'Administrador'
  return user.value?.role === 'advisor' ? 'Orientador · leitura' : 'Avaliador · leitura'
})
</script>

<template>
  <div class="sidebar-inner">
    <LabBrand to="/" @click="$emit('navigate')" />
    <nav class="nav-list" aria-label="Navegação principal">
      <div v-for="group in groups" :key="group.title" class="nav-group">
        <p class="nav-group-title">{{ group.title }}</p>
        <NuxtLink
          v-for="link in group.links"
          :key="link.to"
          :to="link.to"
          class="nav-link"
          data-press="prism"
          @click="$emit('navigate')"
        >
          <UIcon :name="link.icon" aria-hidden="true" />
          {{ link.label }}
        </NuxtLink>
      </div>
    </nav>
    <div class="sidebar-bottom">
      <NuxtLink
        v-if="user?.role === 'admin'"
        to="/configuracoes"
        class="nav-link"
        data-press="prism"
        @click="$emit('navigate')"
      ><UIcon name="i-lucide-settings-2" aria-hidden="true" />Configurações</NuxtLink>
      <div class="user-row">
        <UserAvatar :name="user?.name" :avatar-url="user?.avatarUrl" />
        <div class="user-details">
          <strong>{{ user?.name }}</strong>
          <small>{{ roleLabel }}</small>
        </div>
        <button type="button" class="icon-button" aria-label="Sair" @click="$emit('logout')">
          <UIcon name="i-lucide-log-out" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>
