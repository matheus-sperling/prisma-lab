<script setup lang="ts">
defineProps<{ titulo: string; descricao?: string }>()
const cartao = ref<HTMLElement | null>(null)
const tela = ref<HTMLElement | null>(null)
let desfazer: (() => void) | undefined
onMounted(() => { desfazer = entrarAcesso(tela.value) })
onBeforeUnmount(() => desfazer?.())
</script>

<template>
  <div ref="tela" class="acesso-tela">
    <FundoTecidoCandles modo="acesso" :foco="cartao" />
    <div class="acesso-veu" aria-hidden="true" />
    <main ref="cartao" class="acesso-cartao">
      <span class="acesso-borda" aria-hidden="true" />
      <MarcaLab />
      <div class="acesso-cabecalho">
        <p class="acesso-sobretitulo">Laboratório de estratégias cripto</p>
        <h1>{{ titulo }}</h1>
        <p v-if="descricao" class="acesso-descricao">{{ descricao }}</p>
      </div>
      <div class="acesso-acoes">
        <slot />
      </div>
    </main>
    <footer class="acesso-rodape">
      <span>Binance Spot</span>
      <span aria-hidden="true">·</span>
      <span>Ambiente Demo</span>
      <span aria-hidden="true">·</span>
      <span>Pesquisa acadêmica</span>
    </footer>
  </div>
</template>

<style scoped>
.acesso-tela {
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
.acesso-tela :is(input, textarea) { user-select: text; }

/* Escurece só o centro, onde fica o cartão: o tecido continua vivo nas bordas. */
.acesso-veu {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: radial-gradient(ellipse 42rem 32rem at 50% 48%, rgb(0 0 0 / .55), transparent 70%);
}

.acesso-cartao {
  /* --fabric-*: escritas pelo fundo a cada quadro (posição da luz, mouse em cima, inclinação). */
  --realce: var(--tecido-pairando, 0);
  /* Quanto do vidro aparece (1: normal). A saída para o Google leva a 0 e deixa só o botão. */
  --vidro: 1;
  position: relative;
  width: 100%;
  max-width: 26rem;
  display: grid;
  gap: 1.75rem;
  padding: 2.5rem;
  border: 1px solid rgb(255 255 255 / calc(.07 * var(--vidro)));
  border-radius: 1.25rem;
  background: color-mix(in srgb, #0b0c0f calc(72% * var(--vidro)), transparent);
  backdrop-filter: blur(18px) saturate(1.2);
  box-shadow:
    0 1px 0 rgb(255 255 255 / calc(.05 * var(--vidro))) inset,
    0 calc(36px + 22px * var(--realce)) calc(110px + 40px * var(--realce)) -20px rgb(0 0 0 / calc(.85 * var(--vidro)));
  transform:
    perspective(1400px)
    rotateX(calc(var(--tecido-inclinacao-y, 0) * -2.2deg))
    rotateY(calc(var(--tecido-inclinacao-x, 0) * 2.2deg))
    translateY(calc(var(--realce) * -4px));
}
/* Borda holográfica: o mesmo filme fino do tecido, só no anel de 1px da borda, acesa perto da luz e
   com um ponto quente branco onde ela bate. Fica abaixo do conteúdo: nunca cobre o texto. */
.acesso-borda {
  position: absolute;
  inset: -1px;
  z-index: 0;
  border-radius: inherit;
  pointer-events: none;
  mask-image: radial-gradient(
    calc(13rem + 7rem * var(--realce)) circle at var(--tecido-luz-x, 50%) var(--tecido-luz-y, -20%),
    #000 0%, rgb(0 0 0 / .35) 45%, transparent 80%
  );
}
.acesso-borda::before {
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  content: '';
  background:
    radial-gradient(
      calc(4rem + 3rem * var(--realce)) circle at var(--tecido-luz-x, 50%) var(--tecido-luz-y, -20%),
      rgb(255 255 255 / calc(.5 + .3 * var(--realce))), transparent 70%
    ),
    /* Cores suaves, interpoladas em oklab: o espectro corre sem divisões marcadas. */
    conic-gradient(from calc(var(--tecido-luz-angulo, 0deg) - 90deg) in oklab, var(--prisma));
  opacity: calc(.7 + .3 * var(--realce));
  /* Só o anel: a área do conteúdo é recortada. A sintaxe padrão vem por último e vale onde existir. */
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
}
/* Sem recorte de máscara, a borda holográfica não aparece (em vez de pintar o cartão inteiro). */
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .acesso-borda { display: none; }
}
/* Reflexo do vidro: uma faixa diagonal estreita, como luz rasante numa lâmina, que desliza com a
   luz do tecido e abre em ciano e violeta nas bordas. Some longe da luz. */
.acesso-cartao::after {
  --rastro: calc((var(--tecido-luz-x, 50%) + var(--tecido-luz-y, -20%)) / 2);
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: linear-gradient(
    135deg,
    transparent calc(var(--rastro) - 16%),
    rgb(150 120 255 / .035) calc(var(--rastro) - 7%),
    rgb(255 255 255 / calc(.06 + .06 * var(--realce))) var(--rastro),
    rgb(90 220 255 / .035) calc(var(--rastro) + 7%),
    transparent calc(var(--rastro) + 16%)
  );
  mix-blend-mode: plus-lighter;
  opacity: var(--vidro);
  mask-image: radial-gradient(26rem circle at var(--tecido-luz-x, 50%) var(--tecido-luz-y, -20%), #000, transparent 75%);
}
.acesso-cartao > :not(.acesso-borda) { position: relative; z-index: 1; }

.acesso-cabecalho { display: grid; gap: .75rem; }
.acesso-sobretitulo {
  color: var(--destaque);
  font-size: .75rem;
  font-weight: 620;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.acesso-cartao h1 { font-size: 2.125rem; line-height: 1.1; }
.acesso-descricao { color: var(--suave); font-size: .9375rem; max-width: 36ch; }

.acesso-acoes { display: grid; justify-items: start; gap: 1rem; }
.acesso-acoes :deep(.google-entrar) { width: 100%; }
.acesso-acoes :deep(.aviso) { width: 100%; }

.acesso-rodape {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .25rem .6rem;
  padding-top: 1.5rem;
  color: var(--apagado);
  font-size: .75rem;
  letter-spacing: .02em;
}

/* Celular: o cartão vira uma folha presa embaixo da tela, na altura do polegar, e o tecido de candles
   fica livre em cima, com a marca grande. A folha continua no rodapé, que leva a margem da barra de
   gestos. A tela fica presa ao viewport (fixed): o documento não tem o que rolar, a barra do navegador
   não some e nada quica. Só rola por dentro se o conteúdo não couber (aparelho muito baixo). */
@media (max-width: 30rem) {
  .acesso-tela {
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
  .acesso-cartao { margin-top: auto; }
  .acesso-veu { background: linear-gradient(to top, rgb(0 0 0 / .7), rgb(0 0 0 / .25) 55%, transparent 80%); }
  .acesso-cartao {
    max-width: none;
    gap: 1.6rem;
    padding: 2rem max(1.5rem, env(safe-area-inset-right)) 1.25rem max(1.5rem, env(safe-area-inset-left));
    border-width: 1px 0 0;
    border-radius: 1.75rem 1.75rem 0 0;
    box-shadow: 0 1px 0 rgb(255 255 255 / calc(.05 * var(--vidro))) inset, 0 -24px 60px -20px rgb(0 0 0 / calc(.8 * var(--vidro)));
    /* A folha é presa às bordas: inclinar descolaria os cantos e empurraria a tela para rolar. */
    transform: none;
  }
  /* A marca sai da folha e fica sobre o tecido, centralizada e maior. */
  .acesso-cartao > .marca {
    position: absolute;
    bottom: calc(100% + 2.75rem);
    left: 50%;
    translate: -50% 0;
    scale: 1.3;
  }
  .acesso-cabecalho { gap: .65rem; }
  .acesso-cartao h1 { font-size: 2rem; }
  .acesso-descricao { max-width: none; font-size: 1rem; line-height: 1.5; }
  .acesso-acoes { gap: .85rem; }
  .acesso-acoes :deep(.google-entrar) { min-height: 3.25rem; font-size: 1rem; }
  .acesso-rodape {
    padding: .35rem 1.5rem calc(1.1rem + env(safe-area-inset-bottom));
    background: color-mix(in srgb, #0b0c0f 72%, transparent);
    backdrop-filter: blur(18px) saturate(1.2);
  }
}
</style>
