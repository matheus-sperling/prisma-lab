<script setup lang="ts">
defineProps<{ title: string; description?: string }>()

const candles = [
  [17, 9], [23, 13], [31, 8], [27, 11], [32, 19], [47, 10], [40, 8],
  [45, 11], [53, 15], [62, 9], [57, 12], [49, 10], [50, 15], [63, 13],
  [70, 9], [67, 8], [73, 12], [83, 7], [78, 11], [86, 12], [93, 7],
]
</script>

<template>
  <div class="access-screen">
    <CandleFabricBackground mood="access" />
    <div class="access-context">
      <LabBrand />
      <div class="access-context-body">
        <p class="access-lead">Laboratório de estratégias cripto</p>
        <p class="access-caption">Pesquisa acadêmica com dados da Binance Spot e operações em ambiente Demo.</p>
        <div class="access-chart" aria-hidden="true">
          <i
            v-for="([level, height], index) in candles"
            :key="index"
            :class="{ falling: [3, 6, 10, 11, 15, 18].includes(index) }"
            :style="{ '--level': `${level}%`, '--body': `${height}%` }"
          />
        </div>
      </div>
    </div>
    <main class="access-main">
      <div class="access-form">
        <h1>{{ title }}</h1>
        <p v-if="description" class="access-description">{{ description }}</p>
        <slot />
      </div>
    </main>
  </div>
</template>

<style scoped>
.access-screen {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  isolation: isolate;
}
.access-context {
  display: flex;
  flex-direction: column;
  gap: 3.5rem;
  justify-content: space-between;
  padding: clamp(2rem, 5vw, 5rem);
  background: color-mix(in srgb, #171e18 55%, transparent);
  border-inline-end: 1px solid #374734;
}
.access-context-body { width: 100%; max-width: 38rem; margin-block: auto; }
.access-lead {
  max-width: 14ch;
  margin-bottom: 1rem;
  font-size: 2.875rem;
  font-weight: 640;
  line-height: 1.06;
  letter-spacing: -.04em;
  text-wrap: balance;
}
.access-caption { max-width: 40ch; color: #bbceb7; }
.access-chart {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: repeat(21, minmax(0, 1fr));
  align-items: end;
  gap: .45rem;
  height: clamp(10rem, 24vw, 17rem);
  margin-top: 2.5rem;
  padding: 1.75rem .6rem .75rem;
  background: repeating-linear-gradient(to top, #6b886532 0 1px, transparent 1px 25%);
}
.access-chart i {
  position: relative;
  height: var(--body);
  width: min(100%, 1rem);
  bottom: calc(var(--level) - var(--body));
  justify-self: center;
  background: #a3d280;
  border-radius: 2px;
}
.access-chart i::before {
  position: absolute;
  content: '';
  inset: -.55rem auto -.55rem 50%;
  width: 1px;
  background: inherit;
}
.access-chart i.falling { background: #d78e98; }
.access-main { display: grid; place-items: center; padding: 2.5rem; }
.access-form { display: grid; justify-items: start; width: 100%; max-width: 25rem; gap: 1.15rem; }
.access-form h1 { font-size: 2.5rem; }
.access-description { color: var(--muted); font-size: 1rem; max-width: 38ch; }
.access-form :deep(.google-sign-in) { width: 100%; margin-top: .35rem; }
.access-form :deep(.access-return) { margin-top: -.3rem; }

@media (max-width: 52rem) {
  .access-screen { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .access-context { padding: 1.25rem max(1.25rem, calc((100% - 25rem) / 2)); border: 0; border-bottom: 1px solid #374734; }
  .access-context-body { display: none; }
  .access-main { place-items: start center; align-content: start; padding: clamp(3rem, 12vh, 6rem) 1.25rem 2.25rem; }
  .access-form h1 { font-size: 2.125rem; }
}
</style>
