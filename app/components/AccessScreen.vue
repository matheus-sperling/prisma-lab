<script setup lang="ts">
// `isEmbedded`: a mesma tela no fim da landing. O título vira h2 (a landing já tem o h1) e a
// entrada só toca quando o cartão aparece na rolagem, não ao montar. `isFabricPaused`: o tecido do
// fundo fica montado, mas parado (a landing monta esta tela cedo, longe da porta).
const props = defineProps<{ title: string; description?: string; isEmbedded?: boolean; isFabricPaused?: boolean }>()
const card = ref<HTMLElement | null>(null)
const screen = ref<HTMLElement | null>(null)
let undo: (() => void) | undefined
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!props.isEmbedded) {
    undo = enterAccessScreen(screen.value)
    return
  }
  // Escondida até a entrada, para o cartão não aparecer pronto e depois sumir para entrar.
  screen.value?.classList.add('is-waiting')
  observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return
    observer?.disconnect()
    screen.value?.classList.remove('is-waiting')
    undo = enterAccessScreen(screen.value)
  }, { threshold: .35 })
  if (card.value) observer.observe(card.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  undo?.()
})
</script>

<template>
  <div ref="screen" class="access-screen">
    <CandleFabricBackground mode="access" :focus="card" :is-paused="isFabricPaused" />
    <div class="access-veil" aria-hidden="true" />
    <main ref="card" class="access-card">
      <span class="access-border" aria-hidden="true" />
      <LabBrand />
      <div class="access-header">
        <p class="access-eyebrow">Laboratório de estratégias cripto</p>
        <component :is="isEmbedded ? 'h2' : 'h1'" class="access-title">{{ title }}</component>
        <p v-if="description" class="access-description">{{ description }}</p>
      </div>
      <div class="access-actions">
        <slot />
      </div>
    </main>
    <footer class="access-footer">
      <span>Binance Spot</span>
      <span aria-hidden="true">·</span>
      <span>Ambiente Demo</span>
      <span aria-hidden="true">·</span>
      <span>Pesquisa acadêmica</span>
    </footer>
  </div>
</template>

<style scoped>
.access-screen {
  position: relative;
  isolation: isolate;
  min-height: 100dvh;
  display: grid;
  grid-template-rows: 1fr auto;
  place-items: center;
  padding: 2rem 1rem 1.25rem;
  background: #050506;
  user-select: none;
}
.access-screen :is(input, textarea) { user-select: text; }
.access-screen.is-waiting :is(.access-card, .access-footer) { opacity: 0; }

/* Escurece só o centro, onde fica o cartão: o tecido continua vivo nas bordas. */
.access-veil {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(ellipse 42rem 32rem at 50% 48%, rgb(0 0 0 / .55), transparent 70%);
}

.access-card {
  /* --fabric-*: escritas pelo fundo a cada quadro (posição da luz, mouse em cima, inclinação). */
  --highlight: var(--fabric-hover, 0);
  /* Quanto do vidro aparece (1: normal). A saída para o Google leva a 0 e deixa só o botão. */
  --glass: 1;
  position: relative;
  width: 100%;
  max-width: 26rem;
  display: grid;
  gap: 1.75rem;
  padding: 2.5rem;
  border: 1px solid rgb(255 255 255 / calc(.07 * var(--glass)));
  border-radius: 1.25rem;
  background: color-mix(in srgb, #0b0c0f calc(72% * var(--glass)), transparent);
  /* O desfoque também segue --glass: sem isso, na saída o cartão seguia borrando o tecido já fechado
     pela íris e deixava um retângulo fantasma com as bordas pontilhadas em volta do botão. */
  backdrop-filter: blur(calc(18px * var(--glass))) saturate(calc(1 + .2 * var(--glass)));
  box-shadow:
    0 1px 0 rgb(255 255 255 / calc(.05 * var(--glass))) inset,
    0 calc(36px + 22px * var(--highlight)) calc(110px + 40px * var(--highlight)) -20px rgb(0 0 0 / calc(.85 * var(--glass)));
  transform:
    perspective(1400px)
    rotateX(calc(var(--fabric-tilt-y, 0) * -2.2deg))
    rotateY(calc(var(--fabric-tilt-x, 0) * 2.2deg))
    translateY(calc(var(--highlight) * -4px));
}
/* Borda holográfica: o mesmo filme fino do tecido, só no anel de 1px da borda, acesa perto da luz e
   com um ponto quente branco onde ela bate, mais forte com o mouse em cima. Fica abaixo do conteúdo.
   A única máscara é a do anel, que nunca muda. O esmaecer longe da luz fica no fundo: o espectro é
   multiplicado por um degradê que vai de branco (na luz) a preto, e o modo screen some com o preto.
   Uma máscara que seguia a luz, por cima de outra, deixava o Firefox acender a borda no lugar errado. */
.access-border {
  position: absolute;
  inset: -1px;
  z-index: 0;
  padding: 1px;
  border-radius: inherit;
  pointer-events: none;
  background:
    radial-gradient(
      calc(2.5rem + 1.5rem * var(--highlight)) circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
      rgb(255 255 255 / calc(.28 + .17 * var(--highlight))), transparent 70%
    ),
    radial-gradient(
      calc(14rem + 8rem * var(--highlight)) circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
      #fff 0%, #8c8c8c 40%, #000 82%
    ),
    /* Cores suaves, interpoladas em oklab: o espectro corre sem divisões marcadas. Ele se repete três
       vezes na volta, para que o trecho aceso perto da luz mostre várias cores do prisma, não uma só. */
    conic-gradient(
      from calc(var(--fabric-light-angle, 0deg) - 60deg) in oklab,
      var(--prism), var(--prism), var(--prism)
    );
  background-blend-mode: normal, multiply, normal;
  mix-blend-mode: screen;
  /* Acende ao aproximar o mouse (a luz segue o cursor e o degradê esmaece longe dela) e por inteiro em cima. */
  opacity: calc(.7 + .3 * var(--highlight));
  /* Só o anel: a área do conteúdo é recortada. A sintaxe padrão vem por último e vale onde existir. */
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
}
/* Sem recorte de máscara, a borda holográfica não aparece (em vez de pintar o cartão inteiro). */
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .access-border { display: none; }
}
/* Reflexo do vidro: uma faixa diagonal estreita, como luz rasante numa lâmina, que desliza com a
   luz do tecido e abre em ciano e violeta nas bordas. Some longe da luz. */
.access-card::after {
  --trail: calc((var(--fabric-light-x, 50%) + var(--fabric-light-y, -20%)) / 2);
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: linear-gradient(
    135deg,
    transparent calc(var(--trail) - 16%),
    rgb(150 120 255 / .035) calc(var(--trail) - 7%),
    rgb(255 255 255 / calc(.06 + .06 * var(--highlight))) var(--trail),
    rgb(90 220 255 / .035) calc(var(--trail) + 7%),
    transparent calc(var(--trail) + 16%)
  );
  mix-blend-mode: plus-lighter;
  opacity: var(--glass);
  mask-image: radial-gradient(26rem circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%), #000, transparent 75%);
}
.access-card > :not(.access-border) { position: relative; z-index: 1; }

.access-header { display: grid; gap: .75rem; }
.access-eyebrow {
  color: var(--accent);
  font-size: .75rem;
  font-weight: 620;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.access-card .access-title { font-size: 2.125rem; font-weight: 600; line-height: 1.1; letter-spacing: -.04em; text-wrap: balance; }
.access-description { color: var(--muted); font-size: .9375rem; max-width: 36ch; }

.access-actions { display: grid; justify-items: start; gap: 1rem; }
.access-actions :deep(.google-sign-in) { width: 100%; }
.access-actions :deep(.notice) { width: 100%; }

.access-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .25rem .6rem;
  padding-top: 1.5rem;
  color: var(--dimmed);
  font-size: .75rem;
  letter-spacing: .02em;
}

/* Celular: a mesma composição do desktop, com o cartão no centro da tela e a marca dentro dele. Só
   encolhem as margens e o padding, e sai a inclinação, que no toque não tem o que seguir. Se o
   conteúdo não couber (aparelho baixo, aviso de erro aberto), a página rola normalmente. */
@media (max-width: 30rem) {
  .access-screen {
    padding:
      calc(env(safe-area-inset-top) + 1.5rem)
      max(1rem, env(safe-area-inset-right))
      calc(env(safe-area-inset-bottom) + 1rem)
      max(1rem, env(safe-area-inset-left));
  }
  .access-veil { background: radial-gradient(ellipse 30rem 26rem at 50% 48%, rgb(0 0 0 / .6), transparent 70%); }
  .access-card {
    gap: 1.5rem;
    padding: 2rem 1.5rem;
    transform: none;
  }
  .access-header { gap: .65rem; }
  .access-card .access-title { font-size: 1.875rem; }
  .access-description { max-width: none; font-size: 1rem; line-height: 1.5; }
  .access-actions { gap: .85rem; }
  .access-actions :deep(.google-sign-in) { min-height: 3.25rem; font-size: 1rem; }
  .access-footer { padding-top: 1.25rem; }
}
</style>
