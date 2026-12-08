# Lente do Presente em ASCII nativo com Binance ao vivo (`#teste`) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a linha do tempo estática de `#teste` pela **Lente do Presente (Abertura da Lente)** em ASCII nativo no WebGL, com 18 candles reais de 1 min do `BTC/USDT` à esquerda varridos em desaceleração até `AGORA` e micro-zoom ao vivo (36 negócios/ticks + candle atual em formação + preço/contagem regressiva reais da Binance) à direita, com onda cromática silenciosa no leque inteiro e zero explosão.

**Architecture:** Um módulo puro de protocolo/estado (`app/utils/live-test-market.ts`) e um composable fino (`app/composables/useLiveTestMarket.ts`) alimentam o motor com snapshots reais da API REST e WebSocket públicos da Binance (com throttle de 220 ms e fallback determinístico sem preço inventado). Os dados são empacotados em duas `DataTexture` O(1) (`18×2` histórico + `36×1` ticks ao vivo) por `app/utils/prism-scene/stage-ascii.ts`, consumidas em `SPECTRUM_PARTICLE_VERTEX` (`app/utils/prism-scene/shaders.ts`), com micro-rótulos ópticos em dois tamanhos (`13 px` / `10,5 px`) via `ray-label-atlas.ts` e orquestração imperativa em `engine.ts` / `PrismSceneCanvas.client.vue` / `index.vue`.

**Tech Stack:** Nuxt 4 / Vue 3, TypeScript, Three.js (`THREE.ShaderMaterial`, GLSL ES 1.00), GSAP, Vitest, Binance Public REST & WebSocket API.

**Spec:** `docs/superpowers/specs/2026-12-08-landing-test-live-lens-design.md`

## Global Constraints
- Apenas `app/utils/prism-scene/engine.ts` pode importar `three`; módulos puros (`stage-ascii.ts`, `ray-label-atlas.ts`, `live-test-market.ts`) não usam `three` nem DOM e rodam direto no Vitest.
- Shaders em GLSL ES 1.00 puro (sem `#version`, `fwidth`, `in`/`out`, palavras reservadas GLSL ou laços sobre velas/ticks — toda amostragem O(1)).
- Nenhum recurso GPU sem `this.track(...)` e descarte em `discard()`, e zero realocação de `DataTexture` a cada tick (atualização in-place no buffer `Uint8Array`).
- Zero explosão (`uBurstState` não é usado em `#teste`), zero overlays HTML/SVG sobre o canvas, zero reatividade Vue por quadro e zero cotação numérica inventada quando desconectado da Binance.
- Convenções de `AGENTS.md`: identificadores/arquivos/uniforms/tipos em inglês sem contrações (`database`, `quantity`, `Percent`, `bollinger`); comentários, textos de tela e commits em pt-BR; `npm test` e `npm run typecheck` verdes antes do commit e push na `main`.

## Review Focus
- **Mercado completamente parado (`max === min` em todos os 36 ticks e no candle atual):** a micro-escala vertical aplica piso mínimo (`>= price * 0.00015`, mínimo `1e-4`), nunca divide por zero nem gera `NaN` nos texels (`Task 2`).
- **Virada real de minuto no WebSocket (`k.x === true` ou `k.t > liveCandle.openTime`):** o candle fechado avança para o fim das 18 velas históricas descartando a mais antiga, mantendo exatamente 18 barras válidas sem duplicação (`Task 3`).
- **Falha parcial da Binance (`klines` responde, mas `aggTrades` falha; ou ambos falham):** com ambos fora, `isLiveConnected` permanece `false` e nenhum preço numérico inventado aparece; com só `klines`, sintetiza os 36 ticks iniciais ao longo do OHLC real mantendo `isLiveConnected: true` (`Task 3`).
- **Entrada/saída repetida de `#teste` e `prefers-reduced-motion: reduce`:** estado ocioso (`IDLE_TEST_PLAYBACK`) fica com a lente fechada (`openEase = 0`) evitando flash antes da entrada; `STILL_TEST_PLAYBACK` abre imediatamente (`openEase = 1`), omite `CONECTANDO BINANCE`, mostra `BACKTEST`, `AGORA`, `DEMO` e congela o retículo `COMPRA · DEMO` (`Task 2` e `Task 5`).
- **Orçamento de largura dos rótulos em `1024×768` e `768 px`:** `BTC 96.418,20 · 00:42` em `10,5 px` (e modo compacto `BTC 96.418,20` abaixo de `420 px` CSS) e `COMPRA · DEMO` cabem em `MAX_GLYPHS_PER_LABEL = 32` e mantêm folga horizontal contra `AGORA` (`u = 0.51`) (`Task 1` e `Task 2`).

---

## Mapa de arquivos
- **Modify:** `app/utils/prism-scene/ray-label-atlas.ts` — novos glifos `:/•`, `MAX_GLYPHS_PER_LABEL = 32`, constantes de tamanho secundário (`10,5 px` / `14 px`).
- **Modify:** `tests/ray-label-atlas.test.ts` — testes dos novos glifos, avanço tipográfico e limite de caracteres.
- **Modify:** `app/utils/prism-scene/stage-ascii.ts` — tipos do snapshot de mercado, `testPlayback` em `StageRevealState`, fallback determinístico de 18 velas + 36 ticks, empacotamento `18×2` + `36×1`, máquina de estados `getTestLensPlaybackFrame`, `IDLE_TEST_PLAYBACK`, `STILL_TEST_PLAYBACK`, formatação do preço/relógio e composição dos rótulos dinâmicos de `#teste`.
- **Modify:** `tests/stage-ascii.test.ts` — cobertura completa dos dados da Lente do Presente, micro-escala com preço parado, playback com desaceleração/resweep/ordem e orçamento de rótulos.
- **Create:** `app/utils/live-test-market.ts` — funções puras de parse e atualização de estado dos endpoints públicos da Binance (`klines`, `aggTrades`, stream `kline_1m` e `aggTrade`).
- **Create:** `app/composables/useLiveTestMarket.ts` — composable Vue com REST seed + WebSocket combinado, throttle de 220 ms e reconexão exponencial.
- **Create:** `tests/live-test-market.test.ts` — testes unitários de parse, virada de minuto, falha parcial/offline e fallback sem preço inventado.
- **Modify:** `app/utils/prism-scene/shaders.ts` — bloco `#teste` em `SPECTRUM_PARTICLE_VERTEX` com Lente do Presente O(1), onda cromática em todo o leque, retículo limpo e `chartHold`.
- **Modify:** `tests/prism-scene-shader.test.ts` — contrato GLSL ES 1.00 dos novos uniforms e restrição O(1) sem laços.
- **Modify:** `app/utils/prism-scene/engine.ts` — `testTicksTexture` rastreada e atualizada in-place, `setTestMarket`, `updateTestPlayback`, `updateStageLabelInstances` com tamanho `primary`/`secondary` e rótulos dinâmicos.
- **Modify:** `app/components/PrismSceneCanvas.client.vue` — expor `setTestMarket` imperativamente via `defineExpose`.
- **Modify:** `app/pages/index.vue` — ativação condicional de `useLiveTestMarket` em `#espectro..#autoria` (desligado em `isReduced` / `<= 720 px`) e sincronia da timeline GSAP de `#teste` com `testPlayback`.

---

### Task 1: Expansão do atlas óptico de rótulos para `#teste`

**Files:**
- Modify: `app/utils/prism-scene/ray-label-atlas.ts:21-106`
- Test: `tests/ray-label-atlas.test.ts`

**Interfaces:**
- Produces em `app/utils/prism-scene/ray-label-atlas.ts`:
  - `STAGE_LABEL_SECONDARY_FONT_SIZE_PX = 10.5`
  - `STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX = 14`
  - `MAX_GLYPHS_PER_LABEL = 32`
  - `MEDIUM_CHARACTERS` contendo `:`, `/`, `•` ao final (59 de 64 células na grade `8×8`, sem deslocar células anteriores).

- [ ] **Step 1: Escrever o teste que falha em `tests/ray-label-atlas.test.ts`**
  Adicionar asserções cobrindo os novos glifos (`:`, `/`, `•`) em células únicas da grade `8×8`, as constantes `STAGE_LABEL_SECONDARY_FONT_SIZE_PX === 10.5` e `STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX === 14`, e a composição completa sem truncamento de `'• DEMO · AO VIVO'`, `'BTC 100.000,00 · 00:42'`, `'CONECTANDO BINANCE'` e `'COMPRA · DEMO'` em `composeStageLabelGlyphs`.

- [ ] **Step 2: Rodar o teste para confirmar que falha**
  Run: `npx vitest run tests/ray-label-atlas.test.ts`
  Expected: FAIL por símbolos faltantes (`STAGE_LABEL_SECONDARY_FONT_SIZE_PX` / glifos `:` e `•` ausentes).

- [ ] **Step 3: Implementar os novos glifos e constantes em `app/utils/prism-scene/ray-label-atlas.ts`**
  - Exportar `STAGE_LABEL_SECONDARY_FONT_SIZE_PX = 10.5` e `STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX = 14`.
  - Atualizar `MAX_GLYPHS_PER_LABEL = 32`.
  - Acrescentar `:/•` ao final de `MEDIUM_CHARACTERS` (`'0123456789↑↓,%+-·.():/•'`).
  - Em `getCharacterAdvance`: retornar `advancePx * 0.74` para `':'`, `advancePx * 0.9` para `'/'` e `advancePx * 0.96` para `'•'`.

- [ ] **Step 4: Rodar os testes de `ray-label-atlas`**
  Run: `npx vitest run tests/ray-label-atlas.test.ts`
  Expected: PASS em todos os casos.

---

### Task 2: Dados puros, micro-escala, playback e rótulos da Lente do Presente (`stage-ascii.ts`)

**Files:**
- Modify: `app/utils/prism-scene/stage-ascii.ts:10-88,396-516`
- Test: `tests/stage-ascii.test.ts`

**Interfaces:**
- Consumes: `StageLabelTone`, `StageLabelAlign`, `StageRevealKey`, `StageRevealState` (próprio arquivo).
- Produces em `app/utils/prism-scene/stage-ascii.ts`:
  - `StageLabelSize = 'primary' | 'secondary'`, `size?: StageLabelSize` em `StageLabelSpec`, `'order'` incluído em `StageRevealKey`, e `testPlayback: number` em `StageRevealState`, `DEFAULT_STAGE_REVEAL`, `COMPLETE_STAGE_REVEAL`, `HIDDEN_TEST_REVEAL` e `composeInitialStageReveal`.
  - `export interface TestCandle { open: number; high: number; low: number; close: number; openTime: number; closeTime: number }`
  - `export interface TestLiveMarketSnapshot { isLiveConnected: boolean; historyCandles: readonly TestCandle[]; liveCandle: TestCandle; ticks: readonly number[]; lastTickDirection: -1 | 0 | 1; lastTickTime: number }`
  - Constantes compartilhadas com o shader: `TEST_HISTORY_BARS = 18`, `TEST_HISTORY_ROWS = 2`, `TEST_TICK_SAMPLES = 36`, `TEST_SPLIT_U = 0.51`, `TEST_HISTORY_MIN_U = 0.02`, `TEST_HISTORY_MAX_U = 0.475`, `TEST_LIVE_MIN_U = 0.575`, `TEST_LIVE_TRAIL_MAX_U = 0.865`, `TEST_LIVE_CANDLE_U = 0.93`, `TEST_LIVE_MAX_U = 0.985`, `TEST_ORDER_U = 0.72`, `TEST_LENS_SCAN_SECONDS = 1.75`, `TEST_LENS_OPEN_SECONDS = 0.68`, `TEST_LENS_RESWEEP_START_SECONDS = 6.2`, `TEST_LENS_RESWEEP_PERIOD_SECONDS = 8.0`, `TEST_ORDER_FIRST_DELAY_SECONDS = 1.8`, `TEST_ORDER_PERIOD_SECONDS = 6.5`, `TEST_ORDER_DURATION_SECONDS = 2.6`, `TEST_COMPACT_WIDTH_PX = 420`.
  - `export interface TestLensAsciiData { historyTexels: Uint8Array; historyWidth: number; historyHeight: number; tickTexels: Uint8Array; tickWidth: number; splitU: number; lastHistoryCloseV: number; liveCandleNorm: { openV: number; closeV: number; lowV: number; highV: number; isUp: boolean }; livePrice: number | null; liveCloseTime: number; isLiveConnected: boolean }`
  - `export interface TestLensPlaybackFrame { scanU: number; isScanning: boolean; isFirstScan: boolean; openEase: number; chromaticFront: number; orderAge: number; orderSide: RuleSignalSide }`
  - `IDLE_TEST_PLAYBACK: Readonly<TestLensPlaybackFrame>` e `STILL_TEST_PLAYBACK: Readonly<TestLensPlaybackFrame>`
  - `composeFallbackTestMarket(): TestLiveMarketSnapshot`
  - `composeTestLensAsciiData(snapshot?: TestLiveMarketSnapshot): TestLensAsciiData`
  - `getTestLensPlaybackFrame(elapsedSeconds: number): TestLensPlaybackFrame`
  - `formatTestLivePriceLabel(price: number, closeTimeMs: number, nowMs: number, isCompact?: boolean): string`
  - `composeTestLensLabels(params: { isLiveConnected: boolean; isReduced: boolean; isCompact: boolean; livePrice: number | null; liveCloseTime: number; nowMs: number; tickFlashSigned: number; openEase: number; orderAge: number; orderSide: RuleSignalSide; liveCloseV: number }): StageLabelSpec[]`

- [ ] **Step 1: Atualizar e escrever testes falhando em `tests/stage-ascii.test.ts`**
  Substituir o bloco antigo de 30 slots pelos testes da Lente do Presente:
  1. `composeFallbackTestMarket()` retorna 18 candles históricos válidos, 1 candle vivo, 36 ticks e `isLiveConnected === false`.
  2. `composeTestLensAsciiData()` gera `historyTexels` (`18×2×4`) com `wickBottom < bodyBottom < bodyTop <= wickTop`, 2 a 4 marcas históricas de compra/venda (`128` ou `255`), `tickTexels` (`36×1×4`) em `[0.18..0.82]` com `livePrice === null` quando `!isLiveConnected`.
  3. **Review Focus (preço parado):** `composeTestLensAsciiData` com todos os 36 ticks e OHLC do candle atual exatamente iguais a `96000` não gera `NaN`, mantém `liveCandleNorm.closeV` centrado perto de `0.5` e todos os texels finitos dentro de `[0..255]`.
  4. `getTestLensPlaybackFrame`: desacelera (`easeOutCubic`) em `0..1.75s` com `openEase === 0`, abre com `easeOutExpo` em `1.75..2.43s`, mantém `openEase === 1` durante o re-sweep em `6.2..7.95s` (só `isScanning === true` e `isFirstScan === false`), e dispara ordens alternadas `'buy'`/`'sell'` a partir de `1.75 + 1.8s` por `2.6s`; `NaN` ou negativo cai seguro no início.
  5. `IDLE_TEST_PLAYBACK` tem `openEase === 0` e `STILL_TEST_PLAYBACK` tem `openEase === 1`, `orderAge > 0` e `isScanning === false`.
  6. `formatTestLivePriceLabel` formata `'BTC 96.418,20 · 00:42'` em modo normal e `'BTC 96.418,20'` em `isCompact: true`, travando segundos fora de `0..59`.
  7. **Review Focus (`prefers-reduced-motion` + colisão em `1024×768`):** `composeTestLensLabels` em `isReduced: true` omite `CONECTANDO BINANCE` e emite `['BACKTEST', 'AGORA', 'DEMO', 'COMPRA · DEMO']`; conectado emite `'• DEMO · AO VIVO'` e `'BTC 96.418,20 · 00:42'` (`size: 'secondary'`) cuja largura em `10,5 px` não sobrepõe `AGORA` (`u = 0.51`) em `460 px` de largura de palco; desconectado com movimento emite `'CONECTANDO BINANCE'` sem preço numérico.
  8. `HIDDEN_TEST_REVEAL` inclui `testPlayback: 0` e `COMPLETE_STAGE_REVEAL` / `DEFAULT_STAGE_REVEAL` incluem `testPlayback: 1`.

- [ ] **Step 2: Rodar `tests/stage-ascii.test.ts` para confirmar que falha**
  Run: `npx vitest run tests/stage-ascii.test.ts`
  Expected: FAIL por exports novos ausentes.

- [ ] **Step 3: Implementar os tipos, empacotamento, playback e rótulos em `app/utils/prism-scene/stage-ascii.ts`**
  - Remover as constantes/funções obsoletas da linha do tempo antiga de 30 slots (`TIMELINE_HISTORY_BARS`, `TIMELINE_DEMO_BARS`, `TIMELINE_SLOTS`, `TIMELINE_NOW_U`, `composeTestTimelineAsciiData`).
  - Implementar detecção determinística de 2–4 extremos locais (mínimos = compra `128`, máximos = venda `255`) sobre as 18 velas históricas, respeitando distância mínima entre marcas para leitura limpa.
  - Na micro-escala dos 36 ticks + `liveCandle`, usar `span = Math.max(rawMax - rawMin, Math.max(referencePrice * 0.00015, 1e-4))` centrado em `(rawMin + rawMax) * 0.5`, garantindo movimento visível em ticks reais de $5–$15 e estabilidade total em mercado parado.
  - Em `composeTestLensLabels`, posicionar o rótulo de ordem (`COMPRA · DEMO` / `VENDA · DEMO`, `size: 'secondary'`, `u = 0.72`) acima/abaixo do nível `liveCloseV` (sempre longe das bordas e do candle em `u = 0.93`) com `revealKey` adequado para modulação pela opacidade da ordem.

- [ ] **Step 4: Rodar os testes de `stage-ascii`**
  Run: `npx vitest run tests/stage-ascii.test.ts`
  Expected: PASS em todos os testes (incluindo os de `#prisma` e retângulos).

---

### Task 3: Feed público ao vivo da Binance (`live-test-market.ts` + `useLiveTestMarket.ts`)

**Files:**
- Create: `app/utils/live-test-market.ts`
- Create: `app/composables/useLiveTestMarket.ts`
- Create: `tests/live-test-market.test.ts`

**Interfaces:**
- Consumes: `TestCandle`, `TestLiveMarketSnapshot`, `TEST_HISTORY_BARS`, `TEST_TICK_SAMPLES` de `~/utils/prism-scene/stage-ascii`.
- Produces em `app/utils/live-test-market.ts`:
  - `parseBinanceKlineRow(raw: unknown): TestCandle | null`
  - `parseBinanceStreamKline(payload: unknown): { candle: TestCandle; isClosed: boolean } | null`
  - `parseBinanceAggTrade(payload: unknown): { price: number; tradeTime: number } | null`
  - `composeInitialTicksFromCandle(candle: TestCandle, count?: number): number[]`
  - `composeSeededTestMarket(rawKlines: unknown, rawAggTrades: unknown, nowMs?: number): TestLiveMarketSnapshot | null`
  - `applyLiveKlineUpdate(current: TestLiveMarketSnapshot, update: { candle: TestCandle; isClosed: boolean }, nowMs?: number): TestLiveMarketSnapshot`
  - `applyLiveTradeUpdate(current: TestLiveMarketSnapshot, trade: { price: number; tradeTime: number }, nowMs?: number): TestLiveMarketSnapshot`
- Produces em `app/composables/useLiveTestMarket.ts`:
  - `useLiveTestMarket(): { snapshot: Readonly<ShallowRef<TestLiveMarketSnapshot>>; start: () => void; stop: () => void }`

- [ ] **Step 1: Escrever testes falhando em `tests/live-test-market.test.ts`**
  Cobrir:
  1. `composeSeededTestMarket` com 19 klines reais da Binance + 36 `aggTrades` produz `isLiveConnected: true`, 18 candles históricos, 1 candle vivo (o 19º) e 36 ticks na ordem cronológica.
  2. **Review Focus (falha parcial/offline):** `composeSeededTestMarket` com `klines` válido e `aggTrades` inválido/vazio ainda retorna `isLiveConnected: true` com 36 ticks sintetizados ao longo do OHLC real do candle atual; com `< 19` klines ou preços `NaN`/`<= 0`, retorna `null`.
  3. **Review Focus (virada real de minuto):** `applyLiveKlineUpdate` atualiza OHLC do minuto atual mantendo 18 barras; quando `isClosed: true` ou `candle.openTime > current.liveCandle.openTime`, promove o candle anterior para o final de `historyCandles` (descartando o índice 0, preservando exatamente 18 barras) e inicia o novo minuto sem duplicação.
  4. `applyLiveTradeUpdate` empilha o preço no fim dos 36 ticks descartando o mais antigo, atualiza `liveCandle.close`/`high`/`low`, define `lastTickDirection` (`+1`, `-1` ou `0` quando igual) e grava `lastTickTime`.

- [ ] **Step 2: Rodar `tests/live-test-market.test.ts` para confirmar que falha**
  Run: `npx vitest run tests/live-test-market.test.ts`
  Expected: FAIL por arquivo inexistente.

- [ ] **Step 3: Implementar `app/utils/live-test-market.ts` e `app/composables/useLiveTestMarket.ts`**
  - Em `app/utils/live-test-market.ts`: implementar os parsers puros e redutores imutáveis seguindo estritamente o protocolo da Binance (`klines`: `[openTime, open, high, low, close, ..., closeTime]`; stream `kline_1m`: `data.k.{t, T, o, h, l, c, x}`; stream `aggTrade`: `data.{p, T}`).
  - Em `app/composables/useLiveTestMarket.ts`: iniciar `snapshot = shallowRef(composeFallbackTestMarket())`. Em `start()`, abrir `wss://stream.binance.com:443/stream?streams=btcusdt@kline_1m/btcusdt@aggTrade`, disparar seed REST em paralelo (`klines?symbol=BTCUSDT&interval=1m&limit=19` + `aggTrades?symbol=BTCUSDT&limit=36`) no `onopen` (guardando por referência de socket para evitar corrida após `stop()`), acumular mensagens num estado pendente e publicar no `snapshot` com throttle de `COMMIT_MS = 220` ms; reconexão com backoff exponencial até `30_000 ms`; fechar socket e limpar timers em `stop()` e `onBeforeUnmount`.

- [ ] **Step 4: Rodar os testes de `live-test-market`**
  Run: `npx vitest run tests/live-test-market.test.ts`
  Expected: PASS em todos os testes.

---

### Task 4: Shader O(1) da Lente do Presente em `SPECTRUM_PARTICLE_VERTEX`

**Files:**
- Modify: `app/utils/prism-scene/shaders.ts:1-15,588-912`
- Test: `tests/prism-scene-shader.test.ts`

**Interfaces:**
- Consumes de `app/utils/prism-scene/stage-ascii.ts`: `TEST_HISTORY_BARS`, `TEST_TICK_SAMPLES`, `TEST_HISTORY_MIN_U`, `TEST_HISTORY_MAX_U`, `TEST_LIVE_MIN_U`, `TEST_LIVE_TRAIL_MAX_U`, `TEST_LIVE_CANDLE_U`, `TEST_LIVE_MAX_U`, `TEST_ORDER_U`.
- Uniforms do bloco `#teste` em `SPECTRUM_PARTICLE_VERTEX`:
  - `uniform sampler2D uTestData;` (`18×2` RGBA8)
  - `uniform sampler2D uTestTicks;` (`36×1` RGBA8)
  - `uniform vec4 uTestRect;` (`minX, minY, width, height`)
  - `uniform vec4 uTestReveal;` (`history, now, demo, orders`)
  - `uniform vec4 uTestMetrics;` (`splitU, historyCount, stageStrength, isLive`)
  - `uniform vec4 uTestLens;` (`scanU, openEase, lastHistCloseV, isScanning`)
  - `uniform vec4 uTestLiveCandle;` (`openV, closeV, lowV, highV`)
  - `uniform vec4 uTestLivePulse;` (`tickFlashSigned, tickWaveAge, orderAge, orderSide`)

- [ ] **Step 1: Atualizar os contratos de shader em `tests/prism-scene-shader.test.ts`**
  Exigir os novos uniforms (`uTestData`, `uTestTicks`, `uTestRect`, `uTestReveal`, `uTestMetrics`, `uTestLens`, `uTestLiveCandle`, `uTestLivePulse`), confirmar ausência de palavras reservadas e ausência de `uTestOrderA`/`uTestOrderB`/laços por slot ou tick (`for (... slot|tick)`), e confirmar que `SPECTRUM_PARTICLE_VERTEX` usa `uTestTicks`, `uTestLens`, `chartHold` e não referencia `uBurstState`.

- [ ] **Step 2: Rodar `tests/prism-scene-shader.test.ts` para confirmar que falha**
  Run: `npx vitest run tests/prism-scene-shader.test.ts`
  Expected: FAIL nos novos uniforms/contratos de `SPECTRUM_PARTICLE_VERTEX`.

- [ ] **Step 3: Implementar o bloco `#teste` da Lente do Presente em `app/utils/prism-scene/shaders.ts`**
  - Atualizar os imports de `stage-ascii.ts` (`TEST_HISTORY_BARS`, `TEST_TICK_SAMPLES`).
  - Substituir o bloco antigo de `#teste` em `SPECTRUM_PARTICLE_VERTEX` por:
    1. **Escopo no leque inteiro (modulada por `testStrength`):** quando `inTestZone`, calcular `splitScreenX = uTestRect.x + splitU * uTestRect.z` e `rightFrac = clamp((home.x - splitScreenX) / max(1.0, uResolution.x - splitScreenX), 0.0, 1.0)`. À esquerda de `splitScreenX`, dessaturar `88%` para prata/grafite técnico; à direita, restaurar iridescência com `chromaticWave = smoothstep(rightFrac - 0.22, rightFrac + 0.04, openEase * 1.24)` + brilho sutil na frente cromática enquanto `openEase < 0.995` + cintilar discreto verde/vermelho na borda direita (`rightFrac > 0.65`) quando `tickWaveAge >= 0.0 && tickWaveAge < 0.7`.
    2. **Limpeza interna do palco (`inRectClear`):** escurecer o fundo atrás de `uTestRect` (`vLevel *= mix(1.0, 0.07, inRectClear * testStrength)`) e amortecer o sopro do cursor dentro do gráfico (`chartHold = inRectClear * testStrength`, aplicando `home + state.xy * (1.0 - chartHold)` no final do vertex shader).
    3. **Esquerda (`u ∈ [TEST_HISTORY_MIN_U, TEST_HISTORY_MAX_U]`):** grade de pontos discretos (`·`), 18 candles históricos em contorno frio (`·` fino nos pavios, `:` / `-` no corpo) acendendo em azul-gelo perto de `scanU` (na primeira varredura — identificada por `openEase < 0.001` — barras à direita de `scanU` ficam apagadas até serem cruzadas; nos re-sweeps posteriores todas permanecem acesas), marcas `+` em ciano/lilás nas barras varridas, e feixe vertical `|` do scanner + rastro tênue enquanto `isScanning > 0.5`.
    4. **Fenda `AGORA` (`splitU`) e hastes ópticas (`u ∈ [splitU, TEST_LIVE_MIN_U]`):** coluna vertical de 1 célula em `splitU` com nó `+` em `--accent` na altura `lastHistCloseV`; duas diagonais ópticas (`/` subindo até `apertureTopV = mix(lastHistCloseV, 0.88, openEase)` e `\` descendo até `apertureBottomV = mix(lastHistCloseV, 0.12, openEase)`).
    5. **Direita (`u ∈ [TEST_LIVE_MIN_U, TEST_LIVE_MAX_U]`, recortada por `testLocal.y ∈ [apertureBottomV, apertureTopV]` e modulada por `demoGate = demoReveal * openEase`):**
       - Curva dos 36 ticks em `u ∈ [TEST_LIVE_MIN_U, TEST_LIVE_TRAIL_MAX_U]` via interpolação horizontal de 2 texels de `uTestTicks`, com traços orientados `- / \` em verde (acima da abertura) ou vermelho (abaixo) e gradiente de recência.
       - Linha horizontal viva de pontos (`·`) na altura `closeV` (piscando verde/vermelho com `tickFlashSigned`) e mira `*` pulsante na ponta direita (`TEST_LIVE_TRAIL_MAX_U`, `closeV`).
       - Candle real em formação em `TEST_LIVE_CANDLE_U`: pavio vertical fino na coluna central e corpo largo de 3 colunas (`abs(cellIndex.x - candleCellX) <= 1.5`) em verde/vermelho luminoso (`artBrightness = 4.5`).
       - Retículo limpo de ordem Demo (em `TEST_ORDER_U`, `orderV = clamp(orderSide > 0.5 ? closeV - 0.14 : closeV + 0.14, 0.28, 0.72)` — mesma fórmula do rótulo em `stage-ascii.ts` — quando `orderAge >= 0.0 && orderAge < 2.6 && orderReveal > 0.01`): centro `*` + duas hastes verticais `|` fechando horizontalmente (`pinchCells = 1.5 + 2.0 * exp(-orderAge / 0.14)`) na cor da ordem — zero explosão.

- [ ] **Step 4: Rodar os testes de shader**
  Run: `npx vitest run tests/prism-scene-shader.test.ts`
  Expected: PASS em todos os casos.

---

### Task 5: Integração em `engine.ts`, `PrismSceneCanvas.client.vue` e `index.vue` + verificação ao vivo

**Files:**
- Modify: `app/utils/prism-scene/engine.ts:30-45,316-332,527-606,1414-1515,1724-1895`
- Modify: `app/components/PrismSceneCanvas.client.vue:1-75`
- Modify: `app/pages/index.vue:14-18,355-376,435-490`

**Interfaces:**
- Consumes: `composeTestLensAsciiData`, `getTestLensPlaybackFrame`, `composeTestLensLabels`, `IDLE_TEST_PLAYBACK`, `STILL_TEST_PLAYBACK`, `TEST_COMPACT_WIDTH_PX`, `TestLiveMarketSnapshot` (`stage-ascii.ts`); `STAGE_LABEL_SECONDARY_FONT_SIZE_PX`, `STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX` (`ray-label-atlas.ts`); `useLiveTestMarket` (`composables/useLiveTestMarket.ts`).
- Produces:
  - `PrismScene.setTestMarket(snapshot: TestLiveMarketSnapshot): void`
  - `PrismSceneCanvas` `defineExpose({ flashRays, setStageReveal, setTestMarket })`

- [ ] **Step 1: Atualizar `app/utils/prism-scene/engine.ts`**
  - Substituir `composeTestTimelineAsciiData()` por `this.testLens = composeTestLensAsciiData()`, criando `this.testDataTexture` (`18×2` RGBA8) e `this.testTicksTexture` (`36×1` RGBA8), ambas com `NearestFilter` e registradas via `this.track(...)`.
  - Trocar os uniforms antigos de `this.spectrumParticles` pelos 8 uniforms da Task 4 (`uTestData`, `uTestTicks`, `uTestRect`, `uTestReveal`, `uTestMetrics`, `uTestLens`, `uTestLiveCandle`, `uTestLivePulse`).
  - Implementar `setTestMarket(snapshot: TestLiveMarketSnapshot)`: recomputa `composeTestLensAsciiData(snapshot)`, copia `historyTexels` e `tickTexels` in-place nos arrays existentes das duas texturas (`needsUpdate = true`), registra `testTickFlashSigned` e `testLastTickSceneTime` quando `snapshot.lastTickTime` avança e solicita novo quadro.
  - Em `updateStageEngravings`: resetar `this.testPlaybackStartTime = -1` fora de `TEST_STOP`; em `TEST_STOP`, rodar `updateTestPlayback(time, deltaSeconds)` usando `STILL_TEST_PLAYBACK` em `isReduced`, `IDLE_TEST_PLAYBACK` quando `stageReveal.testPlayback <= 0.5`, ou `getTestLensPlaybackFrame(time - this.testPlaybackStartTime)`, decaindo `testTickFlashSigned` suavemente e preenchendo `uTestMetrics`, `uTestLens`, `uTestLiveCandle`, `uTestLivePulse`.
  - Em `updateStageLabelInstances`: para `TEST_STOP`, gerar os rótulos via `composeTestLensLabels(...)` com `isCompact = (rect.width / pixelRatio) < TEST_COMPACT_WIDTH_PX`, suportar `label.size === 'secondary'` usando `STAGE_LABEL_SECONDARY_FONT_SIZE_PX` e `STAGE_LABEL_SECONDARY_CAPSULE_HEIGHT_PX`, e modular a opacidade dos rótulos da direita por `openEase` e do rótulo de ordem pelo fade suave de `orderAge` (`smoothstep(0, 0.18) * (1 - smoothstep(1.9, 2.6))`).

- [ ] **Step 2: Expor `setTestMarket` em `app/components/PrismSceneCanvas.client.vue`**
  Guardar `pendingTestMarket: TestLiveMarketSnapshot | null = null` (mesmo padrão de `pendingStageReveal`), aplicar após criar `PrismScene` no `onMounted` e expor `setTestMarket` em `defineExpose`.

- [ ] **Step 3: Conectar `useLiveTestMarket` e sincronia GSAP em `app/pages/index.vue`**
  - Instanciar `useLiveTestMarket()` e ativar somente quando `activeStop >= 3 && activeStop <= 5 && !isReduced && !isNarrow` (parando automaticamente fora dessa janela ou em `handleReducedChange` / mudança de `narrowQuery`).
  - Observar `testMarketSnapshot` (`shallowRef`) chamando `sceneCanvas.value?.setTestMarket(snapshot)`.
  - Em `composeDetailTimeline` (`case 'teste'`):
    - `onStart`: reseta para `HIDDEN_TEST_REVEAL` (`testPlayback: 0`).
    - `t = 0.25`: anima `testHistory: 1` (`0.4s`), `testNow: 1` (`0.35s`) e ativa `testPlayback: 1` imediatamente (iniciando o scanner de `1,75 s`).
    - `t = 0.35` / `0.55`: revela `Backtest` e o elo HTML.
    - `t = 1.95`: revela `Experimento` HTML e fixa `testDemo: 1`, `testOrders: 1` (em sincronia exata com a abertura da lente em `0.25 + 1.75 = 2.0 s`).

- [ ] **Step 4: Rodar suíte completa de testes e typecheck**
  Run: `npm test`
  Expected: Todos os testes passando sem falhas.
  Run: `npm run typecheck`
  Expected: Zero erros de TypeScript.

- [ ] **Step 5: Verificação visual ao vivo no navegador (dev server)**
  Subir o servidor local (`npm run dev`), abrir a landing na parada `#teste` em `1440×900` e `1024×768` (mais verificação rápida de `#prisma`, `#espectro`, `prefers-reduced-motion` e `<= 720px`) via `orca` browser / inspeção ao vivo, confirmando:
  - 18 candles históricos frios varridos em desaceleração → abertura óptica suave em `AGORA` sem explosão → onda cromática no leque inteiro → curva de 36 ticks + candle real ao vivo da Binance + preço/relógio sem colisão com `AGORA` → retículo limpo de ordem Demo;
  - zero erros no console do navegador e zero regressão nas outras paradas.

- [ ] **Step 6: Revisão de código, commit e push na `main`**
  Revisar o diff completo contra a spec e `AGENTS.md`, confirmar `npm test` e `npm run typecheck` verdes novamente e fazer commit + push na branch `main` (iniciando publicação automática).
