<script setup lang="ts">
import { scrollToSection } from '~/composables/useChoreography'

const props = defineProps<{ sections: { id: string; label: string }[] }>()
// Destaca a última seção cujo topo já passou da linha de leitura. No fim da
// página, a última seção é destacada mesmo que seja curta demais para chegar lá.
const current = ref(props.sections[0]?.id ?? '')
const hold = createSectionHold()
let frame = 0
function update() {
  frame = 0
  const held = hold.heldAt(window.scrollY)
  if (held) {
    current.value = held
    return
  }
  const root = document.documentElement
  const last = props.sections.at(-1)
  if (last && window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 2) {
    current.value = last.id
    return
  }
  const line = window.innerHeight * 0.45
  let active = props.sections[0]?.id ?? ''
  for (const section of props.sections) {
    const element = document.getElementById(section.id)
    if (element && element.getBoundingClientRect().top <= line) active = section.id
  }
  current.value = active
}
function schedule() { if (!frame) frame = requestAnimationFrame(update) }
// Clique num chip: rola até o título da seção ficar logo abaixo da barra superior (o salto nativo da
// âncora o deixava escondido atrás dela). O endereço ganha o #id sem acionar a rolagem do router.
function go(event: MouseEvent, id: string) {
  const target = document.getElementById(id)
  if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  current.value = id
  hold.start(id)
  scrollToSection(target, {
    reveal: false,
    onArrive: () => hold.settle(window.scrollY),
    onInterrupt: () => { hold.release(); schedule() },
  })
  history.replaceState(history.state, '', `#${id}`)
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
}
// No celular os chips rolam para o lado: mantém o chip da seção atual à vista.
const list = useTemplateRef<HTMLElement>('list')
watch(current, id => {
  const strip = list.value
  const chip = strip?.querySelector<HTMLElement>(`a[href="#${id}"]`)
  if (!chip || !strip || strip.scrollWidth <= strip.clientWidth) return
  // Só mexe na rolagem lateral da faixa, nunca na da página.
  const left = chip.offsetLeft - strip.offsetLeft
  if (left < strip.scrollLeft || left + chip.offsetWidth > strip.scrollLeft + strip.clientWidth) {
    strip.scrollTo({ left: left - 16, behavior: 'smooth' })
  }
})
onMounted(() => {
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule, { passive: true })
  update()
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
  if (frame) cancelAnimationFrame(frame)
})
</script>

<template>
  <nav class="section-nav" aria-label="Nesta página">
    <p>Nesta página</p>
    <ul ref="list">
      <li v-for="section in sections" :key="section.id">
        <a :href="`#${section.id}`" :aria-current="current === section.id ? 'location' : undefined" @click="go($event, section.id)">{{ section.label }}</a>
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
  box-shadow: 0 0 10px rgb(var(--accent-rgb) / .7);
}
@media (max-width: 48rem) {
  .section-nav { position: static; grid-column: 1; }
  .section-nav p { padding-inline: 0; }
  /* Uma linha só, rolando para o lado, em vez de três linhas de chips. Sai até a borda da tela. */
  .section-nav ul {
    display: flex;
    flex-wrap: nowrap;
    gap: .4rem;
    margin-inline: calc(var(--page-gutter) * -1);
    padding-inline: var(--page-gutter);
    overflow-x: auto;
    border: 0;
    scroll-padding-inline: var(--page-gutter);
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .section-nav ul::-webkit-scrollbar { display: none; }
  .section-nav li { flex: none; scroll-snap-align: start; }
  .section-nav a { min-height: 2.75rem; padding-inline: .85rem; border: 1px solid var(--line); border-radius: 999px; background: color-mix(in srgb, var(--panel) 85%, transparent); white-space: nowrap; }
  .section-nav a[aria-current] { border-color: var(--accent-line); color: var(--accent); }
  .section-nav a[aria-current]::before { display: none; }
}
</style>
