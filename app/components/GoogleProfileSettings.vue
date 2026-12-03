<script setup lang="ts">
import { getRoleLabel } from '#shared/utils/access'

const { user } = useUserSession()
</script>

<template>
  <section v-if="user" id="perfil" class="panel">
    <div class="panel-header"><h2>Conta do Google</h2><span class="meta-text">{{ getRoleLabel(user.role) }}</span></div>
    <div class="panel-body profile-summary">
      <UserAvatar :name="user.name" :avatar-url="user.avatarUrl" size="large" />
      <div class="profile-details">
        <strong>{{ user.name }}</strong>
        <span>{{ user.email }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.profile-summary { display: flex; align-items: center; gap: .85rem; }
.profile-details { display: grid; gap: .2rem; min-width: 0; overflow-wrap: anywhere; }
.profile-details span { color: var(--muted); font-size: .875rem; }
</style>
