<script setup lang="ts">
defineProps<{ sections: { id: string; label: string }[] }>()
</script>

<template>
  <nav class="section-nav" aria-label="Nesta página">
    <p>Nesta página</p>
    <ul>
      <li v-for="section in sections" :key="section.id">
        <a :href="`#${section.id}`">{{ section.label }}</a>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.section-nav { position: sticky; top: 5rem; grid-column: 2; grid-row: 1; }
.section-nav p { padding: 0 .75rem .5rem; color: var(--faint); font-size: .8125rem; font-weight: 620; }
.section-nav ul { border-top: 1px solid var(--line); padding-top: .35rem; }
.section-nav a {
  display: flex;
  align-items: center;
  min-height: 2.75rem;
  padding: .35rem .75rem;
  border-radius: .5rem;
  color: var(--muted);
  font-size: .875rem;
}
.section-nav a:hover { color: var(--text); background: var(--panel-raised); }
@media (max-width: 48rem) {
  .section-nav { position: static; grid-column: 1; }
  .section-nav p { padding-inline: 0; }
  .section-nav ul { display: flex; flex-wrap: wrap; gap: 0 .4rem; }
  .section-nav a { color: var(--accent); padding-inline: .5rem; }
}
</style>
