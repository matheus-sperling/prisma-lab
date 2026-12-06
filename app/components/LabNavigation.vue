<script setup lang="ts">
defineProps<{
  groups: NavigationGroup[]
}>()
defineEmits<{ navigate: []; signOut: [] }>()

import { canManageLab, getRoleLabel } from '#shared/utils/access'
import type { NavigationGroup } from '~/utils/navigation'

const { user } = useUserSession()
// Ao sair, a sessão zera antes de a página trocar: o painel segue mostrando quem estava logado
// (sem o avatar "?" e o papel padrão) até sair de cena.
const shownUser = shallowRef(user.value)
watch(user, (next) => { if (next) shownUser.value = next })
const userRole = computed(() => getRoleLabel(shownUser.value?.role))
</script>

<template>
  <div class="sidebar-inner">
    <LabBrand to="/painel" @click="$emit('navigate')" />
    <nav class="navigation-list" aria-label="Navegação principal">
      <div v-for="group in groups" :key="group.title" class="navigation-group">
        <p class="navigation-group-title">{{ group.title }}</p>
        <NuxtLink
          v-for="link in group.links"
          :key="link.to"
          :to="link.to"
          class="navigation-item"
          data-press="prism"
          @click="$emit('navigate')">
          <UIcon :name="link.icon" aria-hidden="true" />
          {{ link.label }}
        </NuxtLink>
      </div>
    </nav>
    <div class="sidebar-base">
      <NuxtLink
        v-if="canManageLab(shownUser?.role)"
        to="/configuracoes"
        class="navigation-item"
        data-press="prism"
        @click="$emit('navigate')"><UIcon name="i-lucide-settings-2" aria-hidden="true" />Configurações</NuxtLink>
      <div class="user-row">
        <UserAvatar :name="shownUser?.name" :avatar-url="shownUser?.avatarUrl" />
        <div class="user-details">
          <strong :title="shownUser?.name">{{ shownUser?.name }}</strong>
          <small>{{ userRole }}</small>
        </div>
        <button type="button" class="icon-button" aria-label="Sair" @click="$emit('signOut')">
          <UIcon name="i-lucide-log-out" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>
