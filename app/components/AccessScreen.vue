<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
const card = ref<HTMLElement | null>(null)
</script>

<template>
  <div class="access-screen">
    <CandleFabricBackground mood="access" :focus="card" />
    <div class="access-veil" aria-hidden="true" />
    <main ref="card" class="access-card">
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
  position: relative;
  width: 100%;
  max-width: 26rem;
  display: grid;
  gap: 1.75rem;
  padding: 2.5rem;
  border: 1px solid rgb(255 255 255 / .07);
  border-radius: 1.25rem;
  background: color-mix(in srgb, #0b0c0f 72%, transparent);
  backdrop-filter: blur(18px) saturate(1.2);
  box-shadow:
    0 1px 0 rgb(255 255 255 / .05) inset,
    0 calc(36px + 22px * var(--hover)) calc(110px + 40px * var(--hover)) -20px rgb(0 0 0 / .85);
  transform:
    perspective(1400px)
    rotateX(calc(var(--fabric-tilt-y, 0) * -2.2deg))
    rotateY(calc(var(--fabric-tilt-x, 0) * 2.2deg))
    translateY(calc(var(--hover) * -4px));
  animation: access-enter .7s cubic-bezier(.2, .7, .2, 1) backwards;
}
/* Borda acesa pela mesma luz que corre no tecido; com o mouse em cima, a luz é o próprio cursor. */
.access-card::before {
  position: absolute;
  inset: -1px;
  padding: 1px;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: radial-gradient(
    calc(16rem + 6rem * var(--hover)) circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
    rgb(255 255 255 / calc(.22 + .38 * var(--hover))),
    transparent 70%
  );
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
}
/* Reflexo suave no vidro, seguindo a luz. */
.access-card::after {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background: radial-gradient(
    28rem circle at var(--fabric-light-x, 50%) var(--fabric-light-y, -20%),
    rgb(255 255 255 / calc(.025 + .04 * var(--hover))),
    transparent 60%
  );
}
.access-card > * { position: relative; z-index: 1; }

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

@keyframes access-enter {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: none; }
}

@media (max-width: 30rem) {
  .access-card { padding: 1.75rem 1.5rem; gap: 1.5rem; }
  .access-card h1 { font-size: 1.75rem; }
}

@media (prefers-reduced-motion: reduce) {
  .access-card { animation: none; transform: none; }
}
</style>
