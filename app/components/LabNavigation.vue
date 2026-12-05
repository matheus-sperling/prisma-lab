<script setup lang="ts">
defineProps<{
  groups: NavigationGroup[]
}>()
defineEmits<{ navigate: []; signOut: [] }>()

import { canManageLab, getRoleLabel } from '#shared/utils/access'
import type { NavigationGroup } from '~/utils/navigation'

const { user } = useUserSession()
const userRole = computed(() => getRoleLabel(user.value?.role))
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
        v-if="canManageLab(user?.role)"
        to="/configuracoes"
        class="navigation-item"
        data-press="prism"
        @click="$emit('navigate')"><UIcon name="i-lucide-settings-2" aria-hidden="true" />Configurações</NuxtLink>
      <div class="user-row">
        <UserAvatar :name="user?.name" :avatar-url="user?.avatarUrl" />
        <div class="user-details">
          <strong :title="user?.name">{{ user?.name }}</strong>
          <small>{{ userRole }}</small>
        </div>
        <button type="button" class="icon-button" aria-label="Sair" @click="$emit('signOut')">
          <UIcon name="i-lucide-log-out" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>
