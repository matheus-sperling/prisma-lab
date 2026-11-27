<script setup lang="ts">
const props = defineProps<{ sections: { id: string; label: string }[] }>()
// Destaca a seção que está na área de leitura (logo abaixo da barra superior).
const current = ref(props.sections[0]?.id ?? '')
let observer: IntersectionObserver | undefined
onMounted(() => {
  const visible = new Map<string, boolean>()
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting)
    const first = props.sections.find(section => visible.get(section.id))
    if (first) current.value = first.id
  }, { rootMargin: '-80px 0px -55% 0px' })
  for (const section of props.sections) {
    const element = document.getElementById(section.id)
    if (element) observer.observe(element)
  }
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <nav class="section-nav" aria-label="Nesta página">
    <p>Nesta página</p>
    <ul>
      <li v-for="section in sections" :key="section.id">
        <a :href="`#${section.id}`" :aria-current="current === section.id ? 'location' : undefined" @click="current = section.id">{{ section.label }}</a>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.section-nav { position: sticky; top: 5rem; grid-column: 2; grid-row: 1; }
.section-nav p {
  padding: 0 .75rem .6rem;
  color: var(--faint);
  font-size: .6875rem;
  font-weight: 600;
  letter-spacing: .09em;
  text-transform: uppercase;
}
.section-nav ul { display: grid; gap: .125rem; border-inline-start: 1px solid var(--line); }
.section-nav a {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 2.5rem;
  padding: .35rem .85rem;
  color: var(--muted);
  font-size: .8125rem;
  transition: color .16s;
}
.section-nav a:hover { color: var(--text); }
.section-nav a[aria-current] { color: var(--text); }
.section-nav a[aria-current]::before {
  position: absolute;
  inset: .55rem auto .55rem -1px;
  width: 2px;
  border-radius: 2px;
  content: '';
  background: var(--accent);
  box-shadow: 0 0 10px rgb(182 230 106 / .7);
}
@media (max-width: 48rem) {
  .section-nav { position: static; grid-column: 1; }
  .section-nav p { padding-inline: 0; }
  .section-nav ul { display: flex; flex-wrap: wrap; gap: .4rem; border: 0; }
  .section-nav a { min-height: 2.75rem; padding-inline: .75rem; border: 1px solid var(--line); border-radius: 999px; }
  .section-nav a[aria-current] { border-color: var(--accent-line); color: var(--accent); }
  .section-nav a[aria-current]::before { display: none; }
}
</style>
