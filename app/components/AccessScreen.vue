<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
const card = ref<HTMLElement | null>(null)
const screen = ref<HTMLElement | null>(null)
let undo: (() => void) | undefined
onMounted(() => { undo = enterAccess(screen.value) })
onBeforeUnmount(() => undo?.())
</script>

<template>
  <div ref="screen" class="access-screen">
    <CandleFabricBackground mood="access" :focus="card" />
    <div class="access-veil" aria-hidden="true" />
    <main ref="card" class="access-card">
      <span class="access-rim" aria-hidden="true" />
      <LabBrand />
      <div class="access-heading">
        <p class="access-eyebrow">Laboratório de estratégias cripto</p>
        <h1>{{ title }}</h1>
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
  --hover: var(--fabric-hover, 0);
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
  backdrop-filter: blur(18px) saturate(1.2);
  box-shadow:
    0 1px 0 rgb(255 255 255 / calc(.05 * var(--glass))) inset,
    0 calc(36px + 22px * var(--hover)) calc(110px + 40px * var(--hover)) -20px rgb(0 0 0 / calc(.85 * var(--glass)));
  transform:
    perspective(1400px)
    rotateX(calc(var(--fabric-tilt-y, 0) * -2.2deg))
    rotateY(calc(var(--fabric-tilt-x, 0) * 2.2deg))
    translateY(calc(var(--hover) * -4px));
}
/* Borda holográfica: o mesmo filme fino do tecido, só no anel de 1px da borda, acesa perto da luz e
   com um ponto quente branco onde ela bate. Fica abaixo do conteúdo: nunca cobre o texto. */
.access-rim {
  position: absolute;
  inset: -1px;
  z-index: 0;
  border-radius: inherit;
  pointer-events: none;
  mask-image: radial-gradient(
    calc(13rem + 7rem * var(--hover)) circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
    #000 0%, rgb(0 0 0 / .35) 45%, transparent 80%
  );
}
.access-rim::before {
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  content: '';
  background:
    radial-gradient(
      calc(4rem + 3rem * var(--hover)) circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
      rgb(255 255 255 / calc(.5 + .3 * var(--hover))), transparent 70%
    ),
    /* Cores suaves, interpoladas em oklab: o espectro corre sem divisões marcadas. */
    conic-gradient(from calc(var(--fabric-light-angle, 0deg) - 90deg) in oklab, var(--prism));
  opacity: calc(.7 + .3 * var(--hover));
  /* Só o anel: a área do conteúdo é recortada. A sintaxe padrão vem por último e vale onde existir. */
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
}
/* Sem recorte de máscara, a borda holográfica não aparece (em vez de pintar o cartão inteiro). */
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .access-rim { display: none; }
}
/* Reflexo do vidro: uma faixa diagonal estreita, como luz rasante numa lâmina, que desliza com a
   luz do tecido e abre em ciano e violeta nas bordas. Some longe da luz. */
.access-card::after {
  --streak: calc((var(--fabric-light-x, 50%) + var(--fabric-light-y, -20%)) / 2);
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: linear-gradient(
    135deg,
    transparent calc(var(--streak) - 16%),
    rgb(150 120 255 / .035) calc(var(--streak) - 7%),
    rgb(255 255 255 / calc(.06 + .06 * var(--hover))) var(--streak),
    rgb(90 220 255 / .035) calc(var(--streak) + 7%),
    transparent calc(var(--streak) + 16%)
  );
  mix-blend-mode: plus-lighter;
  opacity: var(--glass);
  mask-image: radial-gradient(26rem circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%), #000, transparent 75%);
}
.access-card > :not(.access-rim) { position: relative; z-index: 1; }

.access-heading { display: grid; gap: .75rem; }
.access-eyebrow {
  color: var(--accent);
  font-size: .75rem;
  font-weight: 620;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.access-card h1 { font-size: 2.125rem; line-height: 1.1; }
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
  color: var(--faint);
  font-size: .75rem;
  letter-spacing: .02em;
}

/* Celular: o cartão vira uma folha presa embaixo da tela, na altura do polegar, e o tecido de candles
   fica livre em cima, com a marca grande. A folha continua no rodapé, que leva a margem da barra de
   gestos. A tela fica presa ao viewport (fixed): o documento não tem o que rolar, a barra do navegador
   não some e nada quica. Só rola por dentro se o conteúdo não couber (aparelho muito baixo). */
@media (max-width: 30rem) {
  .access-screen {
    position: fixed;
    inset: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden auto;
    overscroll-behavior: none;
    padding: calc(env(safe-area-inset-top) + clamp(6rem, 18svh, 8.5rem)) 0 0;
  }
  /* margin-top: auto em vez de justify-content: flex-end, que deixaria o topo inalcançável se transbordar. */
  .access-card { margin-top: auto; }
  .access-veil { background: linear-gradient(to top, rgb(0 0 0 / .7), rgb(0 0 0 / .25) 55%, transparent 80%); }
  .access-card {
    max-width: none;
    gap: 1.6rem;
    padding: 2rem max(1.5rem, env(safe-area-inset-right)) 1.25rem max(1.5rem, env(safe-area-inset-left));
    border-width: 1px 0 0;
    border-radius: 1.75rem 1.75rem 0 0;
    box-shadow: 0 1px 0 rgb(255 255 255 / calc(.05 * var(--glass))) inset, 0 -24px 60px -20px rgb(0 0 0 / calc(.8 * var(--glass)));
    /* A folha é presa às bordas: inclinar descolaria os cantos e empurraria a tela para rolar. */
    transform: none;
  }
  /* A marca sai da folha e fica sobre o tecido, centralizada e maior. */
  .access-card > .brand {
    position: absolute;
    bottom: calc(100% + 2.75rem);
    left: 50%;
    translate: -50% 0;
    scale: 1.3;
  }
  .access-heading { gap: .65rem; }
  .access-card h1 { font-size: 2rem; }
  .access-description { max-width: none; font-size: 1rem; line-height: 1.5; }
  .access-actions { gap: .85rem; }
  .access-actions :deep(.google-sign-in) { min-height: 3.25rem; font-size: 1rem; }
  .access-footer {
    padding: .35rem 1.5rem calc(1.1rem + env(safe-area-inset-bottom));
    background: color-mix(in srgb, #0b0c0f 72%, transparent);
    backdrop-filter: blur(18px) saturate(1.2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .access-card { transform: none; }
}
</style>
