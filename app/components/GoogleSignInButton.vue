<script setup lang="ts">
import { leaveAccess } from '~/composables/useChoreography'

const props = defineProps<{ to: string }>()
const link = ref<HTMLAnchorElement | null>(null)
const busy = ref(false)
let revert: (() => void) | undefined

// Clique simples: a tela faz a "ignição" e só então vai para o Google. Clique com modificador ou
// do meio (nova aba/janela) segue o comportamento normal do link.
function start(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (busy.value) return
  busy.value = true
  const exit = leaveAccess(link.value)
  revert = exit.revert
  exit.done.then(() => window.location.assign(props.to))
}

// Voltar do Google pelo histórico restaura a página do cache já no fim da animação: desfaz.
function restore(event: PageTransitionEvent) {
  if (!event.persisted) return
  revert?.()
  revert = undefined
  busy.value = false
}
onMounted(() => window.addEventListener('pageshow', restore))
onBeforeUnmount(() => {
  window.removeEventListener('pageshow', restore)
  revert?.()
})
</script>

<template>
  <a ref="link" :href="to" class="google-sign-in" data-press="off" :class="{ 'is-busy': busy }" :aria-busy="busy || undefined" @click="start">
    <span class="google-trace" aria-hidden="true" />
    <img class="google-mark" src="/google-g.png" alt="" width="18" height="18" />
    <span class="google-label">
      <span class="google-label-idle" :aria-hidden="busy || undefined">Continuar com Google</span>
      <span class="google-label-busy" :aria-hidden="!busy || undefined">Conectando…</span>
    </span>
  </a>
</template>

<style scoped>
@property --trace-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

.google-sign-in {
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
.google-sign-in:hover { background: #f2f2f2; }
.google-sign-in:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
.google-sign-in.is-busy {
  cursor: progress;
  border-color: transparent;
  background: #fff;
  box-shadow: 0 0 28px -4px rgb(143 164 255 / .55), 0 0 64px -12px rgb(127 224 187 / .45);
}

.google-mark { flex-shrink: 0; transition: transform .8s cubic-bezier(.65, 0, .35, 1), filter .4s ease; }
.is-busy .google-mark { transform: rotate(360deg); filter: drop-shadow(0 0 6px rgb(143 164 255 / .8)); }

/* Os dois rótulos ocupam o mesmo lugar; o de espera sobe por trás de uma máscara, como o título. */
.google-label { display: grid; overflow: hidden; }
.google-label > * { grid-area: 1 / 1; transition: transform .55s cubic-bezier(.16, 1, .3, 1), opacity .3s ease; }
.google-label-busy { transform: translateY(110%); opacity: 0; }
.is-busy .google-label-idle { transform: translateY(-110%); opacity: 0; }
.is-busy .google-label-busy { transform: none; opacity: 1; }

/* Traço holográfico: um cometa com a paleta da borda do cartão girando pelo anel do botão. */
.google-trace {
  position: absolute;
  inset: -2px;
  padding: 2px;
  border-radius: 6px;
  pointer-events: none;
  opacity: 0;
  background: conic-gradient(
    from var(--trace-angle) in oklab,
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
.is-busy .google-trace { opacity: 1; animation: google-trace 1.1s linear infinite; }
@keyframes google-trace { to { --trace-angle: 360deg; } }
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .google-trace { display: none; }
}

/* Reflexo que atravessa o botão uma vez no clique. */
.google-sign-in::after {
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
.is-busy::after { animation: google-sheen .8s cubic-bezier(.4, 0, .2, 1) .05s; }
@keyframes google-sheen {
  0% { opacity: 1; background-position: 130% 0; }
  100% { opacity: 1; background-position: -30% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .google-sign-in, .google-mark, .google-label > *, .google-trace { transition: none; }
  .is-busy .google-mark { transform: none; }
  .is-busy .google-trace { animation: none; }
  .is-busy::after { animation: none; }
}
</style>
