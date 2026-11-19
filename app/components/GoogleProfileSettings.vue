<script setup lang="ts">
const { user } = useUserSession()
</script>

<template>
  <section v-if="user" id="perfil" class="panel mb-6 profile-panel">
    <div class="panel-header"><h2>Conta do Google</h2></div>
    <div class="panel-body profile-summary">
      <UserAvatar :name="user.name" :avatar-url="user.avatarUrl" size="lg" />
      <div class="profile-details">
        <strong>{{ user.name }}</strong>
        <span>{{ user.email }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.profile-panel { scroll-margin-top: 24px; }
.profile-summary { display: flex; align-items: center; gap: 14px; }
.profile-details { display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
.profile-details span { color: #7f8fa6; font-size: 0.875rem; }
</style>
