<script setup lang="ts">
import { rolarAteSecao } from '~/composables/coreografia'

const props = defineProps<{ secoes: { id: string; rotulo: string }[] }>()
// Destaca a última seção cujo topo já passou da linha de leitura. No fim da
// página, a última seção é destacada mesmo que seja curta demais para chegar lá.
const atual = ref(props.secoes[0]?.id ?? '')
const fixacao = criarFixacaoSecao()
let quadro = 0
function atualizarDestaque() {
  quadro = 0
  const fixada = fixacao.fixadaEm(window.scrollY)
  if (fixada) {
    atual.value = fixada
    return
  }
  const raiz = document.documentElement
  const ultimo = props.secoes.at(-1)
  if (ultimo && window.scrollY > 0 && window.innerHeight + window.scrollY >= raiz.scrollHeight - 2) {
    atual.value = ultimo.id
    return
  }
  const linha = window.innerHeight * 0.45
  let ativo = props.secoes[0]?.id ?? ''
  for (const secao of props.secoes) {
    const elemento = document.getElementById(secao.id)
    if (elemento && elemento.getBoundingClientRect().top <= linha) ativo = secao.id
  }
  atual.value = ativo
}
function agendar() { if (!quadro) quadro = requestAnimationFrame(atualizarDestaque) }
// Clique num chip: rola até o título da seção ficar logo abaixo da barra superior (o salto nativo da
// âncora o deixava escondido atrás dela). O endereço ganha o #id sem acionar a rolagem do router.
function ir(evento: MouseEvent, id: string) {
  const alvo = document.getElementById(id)
  if (!alvo || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return
  evento.preventDefault()
  atual.value = id
  fixacao.iniciar(id)
  rolarAteSecao(alvo, {
    revelar: false,
    aoChegar: () => fixacao.assentar(window.scrollY),
    aoInterromper: () => { fixacao.liberar(); agendar() },
  })
  history.replaceState(history.state, '', `#${id}`)
  if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1')
  alvo.focus({ preventScroll: true })
}
// No celular os chips rolam para o lado: mantém o chip da seção atual à vista.
const lista = useTemplateRef<HTMLElement>('lista')
watch(atual, id => {
  const faixa = lista.value
  const etiqueta = faixa?.querySelector<HTMLElement>(`a[href="#${id}"]`)
  if (!etiqueta || !faixa || faixa.scrollWidth <= faixa.clientWidth) return
  // Só mexe na rolagem lateral da faixa, nunca na da página.
  const esquerda = etiqueta.offsetLeft - faixa.offsetLeft
  if (esquerda < faixa.scrollLeft || esquerda + etiqueta.offsetWidth > faixa.scrollLeft + faixa.clientWidth) {
    faixa.scrollTo({ left: esquerda - 16, behavior: 'smooth' })
  }
})
onMounted(() => {
  window.addEventListener('scroll', agendar, { passive: true })
  window.addEventListener('resize', agendar, { passive: true })
  atualizarDestaque()
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', agendar)
  window.removeEventListener('resize', agendar)
  if (quadro) cancelAnimationFrame(quadro)
})
</script>

<template>
  <nav class="navegacao-secoes" aria-label="Nesta página">
    <p>Nesta página</p>
    <ul ref="lista">
      <li v-for="secao in secoes" :key="secao.id">
        <a :href="`#${secao.id}`" :aria-current="atual === secao.id ? 'location' : undefined" @click="ir($event, secao.id)">{{ secao.rotulo }}</a>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.navegacao-secoes { position: sticky; top: 5rem; grid-column: 2; grid-row: 1; }
.navegacao-secoes p {
  padding: 0 .75rem .6rem;
  color: var(--apagado);
  font-size: .6875rem;
  font-weight: 600;
  letter-spacing: .09em;
  text-transform: uppercase;
}
.navegacao-secoes ul { display: grid; gap: .125rem; border-inline-start: 1px solid var(--linha); }
.navegacao-secoes a {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 2.5rem;
  padding: .35rem .85rem;
  color: var(--suave);
  font-size: .8125rem;
  transition: color .16s;
}
.navegacao-secoes a:hover { color: var(--texto); }
.navegacao-secoes a[aria-current] { color: var(--texto); }
.navegacao-secoes a[aria-current]::before {
  position: absolute;
  inset: .55rem auto .55rem -1px;
  width: 2px;
  border-radius: 2px;
  content: '';
  background: var(--destaque);
  box-shadow: 0 0 10px rgb(var(--destaque-rgb) / .7);
}
@media (max-width: 48rem) {
  .navegacao-secoes { position: static; grid-column: 1; }
  .navegacao-secoes p { padding-inline: 0; }
  /* Uma linha só, rolando para o lado, em vez de três linhas de chips. Sai até a borda da tela. */
  .navegacao-secoes ul {
    display: flex;
    flex-wrap: nowrap;
    gap: .4rem;
    margin-inline: calc(var(--margem-pagina) * -1);
    padding-inline: var(--margem-pagina);
    overflow-x: auto;
    border: 0;
    scroll-padding-inline: var(--margem-pagina);
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .navegacao-secoes ul::-webkit-scrollbar { display: none; }
  .navegacao-secoes li { flex: none; scroll-snap-align: start; }
  .navegacao-secoes a { min-height: 2.75rem; padding-inline: .85rem; border: 1px solid var(--linha); border-radius: 999px; background: color-mix(in srgb, var(--painel) 85%, transparent); white-space: nowrap; }
  .navegacao-secoes a[aria-current] { border-color: var(--destaque-linha); color: var(--destaque); }
  .navegacao-secoes a[aria-current]::before { display: none; }
}
</style>
