<script setup lang="ts">
import { sairAcesso } from '~/composables/coreografia'

const props = defineProps<{ destino: string }>()
const link = ref<HTMLAnchorElement | null>(null)
const ocupado = ref(false)
let desfazer: (() => void) | undefined

// Clique simples: a tela faz a "ignição" e só então vai para o Google. Clique com modificador ou
// do meio (nova aba/janela) segue o comportamento normal do link.
function inicio(evento: MouseEvent) {
  if (evento.defaultPrevented || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return
  evento.preventDefault()
  if (ocupado.value) return
  ocupado.value = true
  const saida = sairAcesso(link.value)
  desfazer = saida.desfazer
  saida.pronto.then(() => window.location.assign(props.destino))
}

// Voltar do Google pelo histórico restaura a página do cache já no fim da animação: desfaz.
function restaurar(evento: PageTransitionEvent) {
  if (!evento.persisted) return
  desfazer?.()
  desfazer = undefined
  ocupado.value = false
}
onMounted(() => window.addEventListener('pageshow', restaurar))
onBeforeUnmount(() => {
  window.removeEventListener('pageshow', restaurar)
  desfazer?.()
})
</script>

<template>
  <a ref="link" :href="destino" class="google-entrar" data-pressao="desligado" :class="{ 'ocupado': ocupado }" :aria-busy="ocupado || undefined" @click="inicio">
    <span class="google-traco" aria-hidden="true" />
    <img class="google-simbolo" src="/google-g.png" alt="" width="18" height="18" />
    <span class="google-rotulo">
      <span class="google-rotulo-livre" :aria-hidden="ocupado || undefined">Continuar com Google</span>
      <span class="google-rotulo-ocupado" :aria-hidden="!ocupado || undefined">Conectando…</span>
    </span>
  </a>
</template>

<style scoped>
@property --traco-angulo {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

.google-entrar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 48px;
  max-width: 100%;
  padding: 9px 16px;
  border: 1px solid #747775;
  border-radius: 4px;
  background: #fff;
  color: #1f1f1f;
  font: 500 14px / 20px 'Google Sans', 'Segoe UI', sans-serif;
  transition: box-shadow .5s ease, border-color .3s ease;
}
.google-entrar:hover { background: #f2f2f2; }
.google-entrar:focus-visible { outline: 2px solid var(--destaque); outline-offset: 4px; }
.google-entrar.ocupado {
  cursor: progress;
  border-color: transparent;
  background: #fff;
  box-shadow: 0 0 28px -4px rgb(143 164 255 / .55), 0 0 64px -12px rgb(127 224 187 / .45);
}

.google-simbolo { flex-shrink: 0; transition: transform .8s cubic-bezier(.65, 0, .35, 1), filter .4s ease; }
.ocupado .google-simbolo { transform: rotate(360deg); filter: drop-shadow(0 0 6px rgb(143 164 255 / .8)); }

/* Os dois rótulos ocupam o mesmo lugar; o de espera sobe por trás de uma máscara, como o título. */
.google-rotulo { display: grid; overflow: hidden; }
.google-rotulo > * { grid-area: 1 / 1; transition: transform .55s cubic-bezier(.16, 1, .3, 1), opacity .3s ease; }
.google-rotulo-ocupado { transform: translateY(110%); opacity: 0; }
.ocupado .google-rotulo-livre { transform: translateY(-110%); opacity: 0; }
.ocupado .google-rotulo-ocupado { transform: none; opacity: 1; }

/* Traço holográfico: um cometa com a paleta da borda do cartão girando pelo anel do botão. */
.google-traco {
  position: absolute;
  inset: -2px;
  padding: 2px;
  border-radius: 6px;
  pointer-events: none;
  opacity: 0;
  background: conic-gradient(
    from var(--traco-angulo) in oklab,
    transparent 0deg, transparent 150deg,
    #b6ec86 200deg, #7fe0bb 240deg, #86d8f0 280deg, #8fa4ff 315deg, #b99cf5 340deg, #fff 360deg
  );
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
  transition: opacity .25s ease;
}
.ocupado .google-traco { opacity: 1; animation: google-traco 1.1s linear infinite; }
@keyframes google-traco { to { --traco-angulo: 360deg; } }
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .google-traco { display: none; }
}

/* Reflexo que atravessa o botão uma vez no clique. */
.google-entrar::after {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: linear-gradient(105deg, transparent 35%, rgb(143 164 255 / .28) 47%, rgb(255 255 255 / .9) 50%, rgb(127 224 187 / .28) 53%, transparent 65%) no-repeat;
  background-size: 250% 100%;
  background-position: 130% 0;
  opacity: 0;
}
.ocupado::after { animation: google-brilho .8s cubic-bezier(.4, 0, .2, 1) .05s; }
@keyframes google-brilho {
  0% { opacity: 1; background-position: 130% 0; }
  100% { opacity: 1; background-position: -30% 0; }
}
</style>
