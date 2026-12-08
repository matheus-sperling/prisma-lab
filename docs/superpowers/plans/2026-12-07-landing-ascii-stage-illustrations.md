# Ilustrações em ASCII nativo no Prisma e no Feixe — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir os overlays HTML/SVG das paradas `#prisma` e `#teste` da landing por ilustrações 100% nativas em WebGL ASCII esculpidas diretamente na grade de partículas do prisma e do leque colorido, compartilhando o sopro do cursor (`uState`) e o atlas óptico com recorte O(1) (`uLabelMask`).

**Architecture:** Um módulo puro `app/utils/prism-scene/stage-ascii.ts` (sem `three` nem DOM) calcula os indicadores reais (`#shared/engine/indicators`), empacota as séries em duas `DataTexture` RGBA8 e calcula retângulos retos (`0°`) inscritos na silhueta do prisma e na faixa segura do feixe. `ASCII_PARTICLE_VERTEX` e `SPECTRUM_PARTICLE_VERTEX` em `shaders.ts` fazem leituras O(1) dessas texturas para esculpir curvas, candles, fenda `AGORA` e ondas de ordem diretamente nos glifos ASCII; `engine.ts` reaproveita `labelMesh`/`labelMaskMesh` (com exclusividade garantida contra `#espectro`) para os micro-rótulos ópticos retos, e `index.vue` dirige os canais de revelação via GSAP sem reatividade do Vue por quadro.

**Tech Stack:** Nuxt 4, Vue 3, TypeScript, Three.js (WebGL2 / GLSL ES 1.00), GSAP (`ScrollTrigger`), Vitest, `#shared/engine/indicators`.

**Spec:** `docs/superpowers/specs/2026-12-07-landing-ascii-stage-illustrations-design.md`

## Global Constraints

- Apenas `app/utils/prism-scene/engine.ts` importa `three`; `stage-ascii.ts` e `ray-label-atlas.ts` permanecem puros e testáveis em Vitest sem DOM/WebGL.
- Shaders estritamente compatíveis com GLSL ES 1.00 (sem `#version`, `out vec4`, `fwidth`, indexação dinâmica nem palavras reservadas listadas em `tests/prism-scene-shader.test.ts`), e sem reintroduzir `uEntry|uExit|vPathInk|uImpact` em `ASCII_PARTICLE_VERTEX`.
- Leituras estritamente O(1) por célula nos shaders de partículas (zero laços sobre candles ou pontos).
- Todos os recursos GPU novos (`DataTexture`) rastreados com `this.track(...)` e descartados em `discard()`.
- Zero overlays HTML/SVG em `#prisma` e `#teste`; nenhum número real de backtest/experimento na landing; manter `prefers-reduced-motion: reduce` completo sem animações contínuas e desligar gravações abaixo de `720px` (`uIsNarrow`).
- Zero reatividade do Vue por quadro na comunicação GSAP → WebGL (`setStageReveal` imperativo).
- Seguir `AGENTS.md`: nomes em inglês no código/uniforms/arquivos; comentários, textos de tela e commits em pt-BR; `npm test` e `npm run typecheck` verdes antes de commit e push na `main`.

## Review Focus

- **Estreitamento de Bollinger e disparo real da regra + codificação RGBA8 sem perda:** garantir que `composeRuleAsciiData()` dispare `RSI(14) < 30 && price > EMA(50)` via `#shared/engine/indicators`, mantenha `bandWidthRatio < 2.6`, e produza `64 × 2 × 4` bytes finitos no intervalo `[0..255]` com `signalU` e `isRsiLow` coerentes (Task 1).
- **Inscrição geométrica real no triângulo do prisma em `1440×900`, `1280×720` e `1024×768`:** garantir que `composePrismAsciiRect` produza um retângulo reto `0°` inteiramente contido dentro do triângulo projetado com margem de cromo (`rimInset`) nas três arestas em todas essas resoluções e sem `NaN` com projeções degeneradas (Task 1).
- **Vão `AGORA` e limites verticais dos candles/marcas em `#teste` + clamping contra texto e trilho:** garantir que os 2 slots de vão (`22..23`) fiquem zerados ao redor de `nowU`, todos os corpos/pavios caibam com folga em `[0.08..0.92]` e `composeBeamAsciiRect` nunca invada `.landing-block` em telas largas nem corte à direita em `1024×768` ou com âncora `NaN` (Task 1).
- **Caracteres de pontuação (`(` e `)`) no atlas 8×8 e desacoplamento do pulso de moeda em `LABEL_GLYPH_VERTEX`:** garantir que `EMA(50)`, `RSI(14)`, `30`, `COMPRA`, `BACKTEST`, `AGORA` e `DEMO` encontrem 100% dos glifos sem colisão de células na grade 8×8 e que `rayIndex < 0.0` zere `candleSurge` sem ler o raio 0 (Tasks 2 e 3).
- **Exclusividade total entre `#espectro` e `#prisma`/`#teste` + replay de `setStageReveal` antes do WebGL montar:** garantir que `MARKET_FADE_IN_STOP = 2.70`, `MARKET_FADE_OUT_STOP = 3.30`, `MARKET_FADE_STOPS = 0.28` zerem `marks.opacity` antes de `2.42` e `3.58` (sem vazamento de 11% em `stop = 4.0`) e que chamadas precoces de `setStageReveal` em `PrismSceneCanvas.client.vue` sejam aplicadas assim que `PrismScene` inicializar (Task 4).

---

## File Structure

- Create: `app/utils/prism-scene/stage-ascii.ts` — geração pura das séries, `DataTexture` RGBA8 de `#prisma` e `#teste`, retângulos inscritos/clamped em px do buffer e tipos `StageRevealState` / `StageRevealPatch`.
- Create: `tests/stage-ascii.test.ts` — testes unitários TDD de todo o módulo `stage-ascii.ts`.
- Modify: `app/utils/prism-scene/ray-label-atlas.ts` & `tests/ray-label-atlas.test.ts` — adição de `(` e `)` nas vagas livres do atlas 8×8, `composeStageLabelGlyphs` e `getStageLabelInk`.
- Modify: `app/utils/prism-scene/shaders.ts` & `tests/prism-scene-shader.test.ts` — gravação ASCII em `ASCII_PARTICLE_VERTEX/FRAGMENT` (`#prisma`) e `SPECTRUM_PARTICLE_VERTEX` (`#teste`), mais guarda `rayIndex < 0.0` em `LABEL_GLYPH_VERTEX`.
- Modify: `app/utils/prism-scene/engine.ts` & `app/components/PrismSceneCanvas.client.vue` — texturas GPU, fade exclusivo de `#espectro`, amortecimento de `POINTER_TILT` em `#prisma`, renderização dos micro-rótulos no `labelMesh`/`labelMaskMesh` compartilhado e `setStageReveal`.
- Modify: `app/pages/index.vue` — sincronização GSAP → `setStageReveal`, remoção de `.landing-stage-art` e limpeza de arquivos antigos (`LandingRuleOverlay.vue`, `LandingTestTimeline.vue`, `rule-illustration.ts`, `tests/rule-illustration.test.ts` e docs antigos do HUD).

---

### Task 1: Módulo puro de dados e geometria ASCII (`stage-ascii.ts`)

**Files:**
- Create: `app/utils/prism-scene/stage-ascii.ts`
- Create: `tests/stage-ascii.test.ts`

**Interfaces:**
- Consumes: `ema`, `rsi`, `sma` de `#shared/engine/indicators`; `PRISM_FACE_CORNERS`, `getCameraPose`, `getFittedFov`, `STOP_COUNT`, `type CameraPose`, `type Vector3` (nos testes) de `./model`.
- Produces (em `app/utils/prism-scene/stage-ascii.ts`):
  - `RULE_DATA_SAMPLES = 64`, `RULE_DATA_ROWS = 2`, `RULE_RSI_THRESHOLD = 30`
  - `TIMELINE_SLOTS = 30`, `TIMELINE_DATA_ROWS = 2`, `TIMELINE_HISTORY_BARS = 22`, `TIMELINE_DEMO_BARS = 6`, `TIMELINE_NOW_U = 23 / 30`
  - `ScreenPoint`, `AsciiStageRect` (`{ minX: number; minY: number; width: number; height: number }`), `StageLabelTone` (`'accent' | 'cyan' | 'green' | 'white' | 'muted'`), `StageLabelSpec` (`{ text: string; u: number; v: number; tone: StageLabelTone; revealKey: 'chart' | 'signal' | 'history' | 'now' | 'demo'; align: 'left' | 'center' | 'right' }`)
  - `StageRevealState` (`{ ruleChart: number; ruleRsi: number; ruleEma: number; ruleSignal: number; rulePulse: number; testHistory: number; testNow: number; testDemo: number; testOrders: number }`), `StageRevealPatch = Partial<StageRevealState>`, `DEFAULT_STAGE_REVEAL`, `COMPLETE_STAGE_REVEAL`
  - `composeExampleCloses(): number[]`
  - `composeRuleAsciiData(): RuleAsciiData` (`{ texels: Uint8Array; width: number; height: number; bandWidthRatio: number; signalIndex: number; signalU: number; signalPriceNorm: number; signalEmaNorm: number; signalRsiNorm: number; rsiThresholdNorm: number; emaEndNorm: number; labels: StageLabelSpec[] }`)
  - `composeTestTimelineAsciiData(): TestTimelineAsciiData` (`{ texels: Uint8Array; width: number; height: number; nowU: number; demoOrders: readonly { u: number; v: number; isBuy: boolean }[]; labels: StageLabelSpec[] }`)
  - `composePrismAsciiRect(apex: ScreenPoint, bottomLeft: ScreenPoint, bottomRight: ScreenPoint, layerHeight: number, pixelRatio: number): AsciiStageRect`
  - `composeBeamAsciiRect(anchor: ScreenPoint, layerWidth: number, layerHeight: number, pixelRatio: number): AsciiStageRect`

- [ ] **Step 1: Escrever os testes unitários TDD que falham em `tests/stage-ascii.test.ts`**

Cobrir:
- `composeExampleCloses()` determinístico + disparo real de `RSI(14) < 30 && price > EMA(50)` via `#shared/engine/indicators` e `bandWidthRatio < 2.6`.
- `composeRuleAsciiData()`: `texels.length === 64 * 2 * 4`, todos os valores inteiros em `[0..255]`, `signalPriceNorm > signalEmaNorm`, `signalRsiNorm < rsiThresholdNorm`, flag `isRsiLow` (`row 1, canal A`) = `255` na coluna de `signalU`, e 4 rótulos (`EMA(50)`, `RSI(14)`, `30`, `COMPRA`) com `(u, v)` dentro de `[0..1]`.
- `composeTestTimelineAsciiData()`: `texels.length === 30 * 2 * 4`, slots `0..21` com `hasCandle === 255` e `isDemo === 0`, slots `22..23` (vão `AGORA`) com todos os canais zerados (`0`), slots `24..29` com `hasCandle === 255` e `isDemo === 255`, corpos/pavios dentro de `[0.08..0.92]`, 2 ordens Demo com `u > nowU`, e 3 rótulos (`BACKTEST`, `AGORA`, `DEMO`).
- `composePrismAsciiRect`: projetando `PRISM_FACE_CORNERS` em `CAMERA_KEYFRAMES[2]` para `1440×900`, `1280×720` e `1024×768` (`pixelRatio = 1` e `2`), verificar que os 4 cantos do retângulo devolvido (convertidos de volta para CSS y-down) ficam estritamente **dentro do triângulo projetado** com folga mínima de borda metálica (`>= 12px` em CSS) e dimensões úteis positivas; verificar também guarda contra pontos degenerados / `NaN`.
- `composeBeamAsciiRect`: em `1440×900`, `1024×768` e `768×640`, verificar que o retângulo fica reto em pixels do buffer (`y` para cima), fora da coluna de texto à esquerda em `1440×900`, respeita `topMargin = 76`, `rightMargin = 68`, `bottomMargin = 28`, não corta à direita em telas intermediárias e não devolve `NaN` para âncora inválida.

- [ ] **Step 2: Rodar o teste para confirmar que falha (RED)**

Run: `npx vitest run tests/stage-ascii.test.ts`
Expected: FAIL (arquivo `app/utils/prism-scene/stage-ascii.ts` ainda não existe).

- [ ] **Step 3: Implementar `app/utils/prism-scene/stage-ascii.ts`**

- Calibrar `EXAMPLE_SEGMENTS` e `EXAMPLE_SEED` como já validado (`bandWidthRatio < 2.6` e disparo real de `RSI(14) < 30 && price > EMA(50)`).
- Reamostrar preço, EMA(50), Bollinger superior/inferior e RSI(14) via interpolação Catmull-Rom para `RULE_DATA_SAMPLES = 64` pontos, normalizando o grupo preço/EMA/Bollinger em `[0.08..0.92]` e RSI em `[0..1]`, e codificando os declives normalizados nos canais G/B da linha 1.
- Gerar a série sintética da linha do tempo (`22` barras históricas + `2` slots vazios + `6` barras Demo = `30` slots), com marcas de backtest nos vales/picos e 2 ordens Demo (`index = 1` compra, `index = 4` venda), mantendo todos os pavios dentro de `[0.14..0.86]` para os marcadores `*` e anéis terem folga vertical.
- Implementar `composePrismAsciiRect`: dada a projeção em px CSS (`y` para baixo) de `apex`, `bottomLeft` e `bottomRight`:
  - Medir o triângulo vertical (`topY = apex.y`, `baseY = Math.min(bottomLeft.y, bottomRight.y)`).
  - Escolher a janela vertical inscrita `[rectTop, rectBottom]` na faixa média-inferior do triângulo (por exemplo `topFraction = 0.34`, `bottomFraction = 0.90` entre `topY` e `baseY`), calcular as interseções exatas das arestas inclinadas esquerda e direita na altura `rectTop` (onde o triângulo é mais estreito!), aplicar `rimInset` (`>= 18px` CSS ou 9% da largura da linha) em ambos os lados e na base, e converter o retângulo inscrito para pixels do buffer WebGL (`y` para cima: `minY = (layerHeight - rectBottom) * pixelRatio`). Isso garante matematicamente 100% de contenção dentro do triângulo em qualquer resolução!
- Implementar `composeBeamAsciiRect`: centralizar na âncora projetada em CSS (`width = min(620, layerWidth * 0.44)`, `height = min(245, layerHeight * 0.30)`), aplicar clamping seguro (esquerda `>= layerWidth * 0.45` cedendo se necessário para não cortar `rightMargin = 68`, topo `>= 76`, base `<= layerHeight - 28`) e converter para pixels do buffer WebGL (`y` para cima).

- [ ] **Step 4: Rodar os testes e confirmar GREEN**

Run: `npx vitest run tests/stage-ascii.test.ts`
Expected: PASS.

---

### Task 2: Extensão do atlas óptico WebGL (`ray-label-atlas.ts`)

**Files:**
- Modify: `app/utils/prism-scene/ray-label-atlas.ts`
- Modify: `tests/ray-label-atlas.test.ts`

**Interfaces:**
- Consumes: `StageLabelTone` de `./stage-ascii` (ou define `StageLabelTone` compartilhado e reexporta).
- Produces (em `app/utils/prism-scene/ray-label-atlas.ts`):
  - `MEDIUM_CHARACTERS` incluindo `(` e `)` (56 de 64 células usadas na grade 8×8, todas únicas).
  - `STAGE_LABEL_FONT_SIZE_PX = 12`, `STAGE_LABEL_CAPSULE_HEIGHT_PX = 14`, `STAGE_LABEL_HORIZONTAL_PADDING_PX = 6`.
  - `composeStageLabelGlyphs(text: string, advancePx: number, align?: 'left' | 'center' | 'right', weight?: RayLabelGlyphWeight): { glyphs: RayLabelGlyphPlacement[]; totalWidthPx: number; capsuleWidthPx: number; capsuleCenterOffsetPx: number }`
  - `getStageLabelInk(tone: StageLabelTone): Color`

- [ ] **Step 1: Adicionar testes RED em `tests/ray-label-atlas.test.ts`**

- Verificar que `(` e `)` existem em `getRayLabelGlyphEntry(char, 'medium')` sem colidir com nenhuma outra célula da grade `8×8`.
- Verificar que `composeStageLabelGlyphs` compõe todos os caracteres de `'EMA(50)'`, `'RSI(14)'`, `'30'`, `'COMPRA'`, `'BACKTEST'`, `'AGORA'`, `'DEMO'` com `offsetAlong` crescente e alinhamento `'left'`, `'center'` e `'right'` exato (`capsuleCenterOffsetPx` = `totalWidthPx / 2` em `'left'`, `0` em `'center'`, `-totalWidthPx / 2` em `'right'`).
- Verificar cores distintas e luminosas retornadas por `getStageLabelInk('accent' | 'cyan' | 'green' | 'white' | 'muted')`.

- [ ] **Step 2: Rodar os testes para confirmar falha (RED)**

Run: `npx vitest run tests/ray-label-atlas.test.ts`
Expected: FAIL (`composeStageLabelGlyphs` não definido e `(` / `)` ausentes).

- [ ] **Step 3: Implementar as extensões em `app/utils/prism-scene/ray-label-atlas.ts`**

- Acrescentar `()` ao final de `MEDIUM_CHARACTERS`.
- Ajustar `getCharacterAdvance` para dar avanço limpo a `(` e `)` (`advancePx * 0.84`).
- Implementar `composeStageLabelGlyphs` (resolvendo cada caractere no peso primário com fallback para `'medium'`/`'semibold'`, tratando espaços e alinhamento `'left' | 'center' | 'right'`) e `getStageLabelInk`.

- [ ] **Step 4: Rodar os testes e confirmar GREEN**

Run: `npx vitest run tests/ray-label-atlas.test.ts`
Expected: PASS.

---

### Task 3: Shaders GLSL de ASCII nativo no Prisma, no Feixe e nos Rótulos (`shaders.ts`)

**Files:**
- Modify: `app/utils/prism-scene/shaders.ts`
- Modify: `tests/prism-scene-shader.test.ts`

**Interfaces:**
- Consumes: `RULE_DATA_SAMPLES`, `TIMELINE_SLOTS` de `./stage-ascii`; `GLSL_GLYPH` de `../candle-fabric/shader`.
- Produces (em `app/utils/prism-scene/shaders.ts`):
  - `ASCII_PARTICLE_VERTEX` / `ASCII_PARTICLE_FRAGMENT` com uniforms `uLabelMask`, `uRuleData`, `uRuleRect`, `uRuleReveal`, `uRulePulse`, `uRuleMetrics` e `varying vec3 vInk`.
  - `SPECTRUM_PARTICLE_VERTEX` com uniforms `uTestData`, `uTestRect`, `uTestReveal`, `uTestMetrics`, `uTestOrderA`, `uTestOrderB`.
  - `LABEL_GLYPH_VERTEX` com guarda `hasRay = step(0.0, rayIndex)` desacoplando `candleSurge` para rótulos das paradas (`rayIndex = -1.0`).

- [ ] **Step 1: Adicionar testes RED de contrato GLSL em `tests/prism-scene-shader.test.ts`**

- Verificar novos uniforms em `ASCII_PARTICLE_VERTEX` (`uLabelMask`, `uRuleData`, `uRuleRect`, `uRuleReveal`, `uRulePulse`, `uRuleMetrics`), ausência de palavras reservadas, ausência de `uEntry|uExit|vPathInk|uImpact`, e `varying vec3 vInk` nos dois shaders do prisma.
- Verificar novos uniforms em `SPECTRUM_PARTICLE_VERTEX` (`uTestData`, `uTestRect`, `uTestReveal`, `uTestMetrics`, `uTestOrderA`, `uTestOrderB`), ausência de palavras reservadas e ausência de laço `for` sobre candles/slots.
- Verificar que `LABEL_GLYPH_VERTEX` desacopla `candleSurge` quando `rayIndex < 0.0`.

- [ ] **Step 2: Rodar os testes de shader para confirmar falha (RED)**

Run: `npx vitest run tests/prism-scene-shader.test.ts`
Expected: FAIL (novos uniforms ainda não declarados).

- [ ] **Step 3: Implementar os shaders em `app/utils/prism-scene/shaders.ts`**

- Em `ASCII_PARTICLE_VERTEX` e `ASCII_PARTICLE_FRAGMENT`:
  - Preservar exatamente a tinta metálica cromo fora de `#prisma` (`uRulePulse.w <= 0.001`), movendo o cálculo da cor padrão para `vInk` (combinando cromo frio nas sombras, verde claro nas altas luzes e branco no sopro).
  - Quando `uRulePulse.w > 0.001`, calcular `(u, v) = (home - uRuleRect.xy) / max(uRuleRect.zw, vec2(1.0))`.
  - Aplicar `uLabelMask.r` para abrir canal óptico limpo atrás de `EMA(50)`, `RSI(14)`, `30` e `COMPRA`.
  - Dentro do retângulo inscrito (com borda suave nas pontas preservando o aro metálico do prisma):
    - Consultar `uRuleData` em 2 texels vizinhos em `u` com interpolação linear manual na linha 0 (`0.25`) e linha 1 (`0.75`) para curvas perfeitamente contínuas sem vazamento entre linhas.
    - Subfaixa superior (`v ∈ [0.38, 0.96]`): desenhar Bollinger (`·` lilás espaçado na nuvem + bordas), `EMA(50)` (`#86d8f0`, `- / \` seguindo `emaSlope`), preço (`#f2f5f9`, `- / \` seguindo `priceSlope`), linha vertical pontilhada `:` no `signalU`, mira pulsante `*`/`+` em `#b6e66a` e pulso `*`/`+` correndo de `signalU` até a borda direita conforme `uRulePulse.z` (`pulseProgress`).
    - Separador em `v ≈ 0.34`: tracejado horizontal discreto `-`.
    - Subfaixa inferior (`v ∈ [0.04, 0.30]`): limiar `30` tracejado `-`, curva `RSI(14)` prateada acendendo em `#b6e66a` (`+`) onde `isRsiLow > 0.5`, e mira `*` alinhada em `signalU`.
    - Atenuar o cromo de fundo dentro da área gravada (`* 0.22`) quando a célula não pertence a nenhum traço, dando contraste cristalino sem criar caixa opaca.
- Em `SPECTRUM_PARTICLE_VERTEX`:
  - Quando `uTestMetrics.z > 0.001`:
    - Calcular `(u, v) = (home - uTestRect.xy) / max(uTestRect.zw, vec2(1.0))` e uma máscara suave de faixa horizontal ao redor de `uTestRect`.
    - À esquerda de `nowU` (`u < nowU`): dessaturar suavemente o fundo do leque para prata/grafite técnico (`mix(vec3(luma), vInk, 0.24)`) e reduzir o brilho do fundo para os candles históricos sobressaírem.
    - Em `nowU` (distância `<= 0.65 * uCell`): fenda vertical luminosa branca (`|` / `:`) modulada por `uTestReveal.y`.
    - Em cada slot (`slotIndex = floor(u * slotCount)`, `cellInSlot = fract(u * slotCount)`): consulta O(1) em `uTestData` (linha 0 = corpo/pavio, linha 1 = `hasCandle, isUp, isDemo, markCode`); desenhar pavio (`|` vertical) e corpo (`+` / `-`, prata no histórico, `--green`/`--red` na Demo, última barra `slotIndex == slotCount - 1` respirando suavemente em `--accent` quando `uTestMetrics.w > 0.5`); desenhar marcadores `*` verdes/vermelhos nos pontos de backtest e ordens Demo.
    - Calcular distância O(1) até `uTestOrderA` e `uTestOrderB` para desenhar anéis ASCII concêntricos (`·` / traços tangentes) expandindo-se suavemente sobre o leque quando `uTestReveal.w > 0.01`.
    - Manter `labelClear` de `uLabelMask` recortando atrás de `BACKTEST`, `AGORA` e `DEMO`.
- Em `LABEL_GLYPH_VERTEX`: multiplicar `candleSurge` por `step(0.0, rayIndex)`.

- [ ] **Step 4: Rodar os testes de shader e confirmar GREEN**

Run: `npx vitest run tests/prism-scene-shader.test.ts`
Expected: PASS.

---

### Task 4: Motor WebGL (`engine.ts`) e ponte Vue (`PrismSceneCanvas.client.vue`)

**Files:**
- Modify: `app/utils/prism-scene/engine.ts`
- Modify: `app/components/PrismSceneCanvas.client.vue`

**Interfaces:**
- Consumes: `composeRuleAsciiData`, `composeTestTimelineAsciiData`, `composePrismAsciiRect`, `composeBeamAsciiRect`, `DEFAULT_STAGE_REVEAL`, `COMPLETE_STAGE_REVEAL`, `type StageRevealPatch`, `type StageRevealState` de `./stage-ascii`; `composeStageLabelGlyphs`, `getStageLabelInk`, `STAGE_LABEL_FONT_SIZE_PX`, `STAGE_LABEL_CAPSULE_HEIGHT_PX`, `STAGE_LABEL_HORIZONTAL_PADDING_PX` de `./ray-label-atlas`; `PRISM_FACE_CORNERS`, `STOP_ANCHORS` de `./model`.
- Produces:
  - `SceneMarks` simplificado para `{ opacity: number; hover: SceneMark | null }` (sem `stage`).
  - `PrismScene.setStageReveal(patch: StageRevealPatch)` e `defineExpose({ flashRays, setStageReveal })` em `PrismSceneCanvas.client.vue`.

- [ ] **Step 1: Atualizar `app/utils/prism-scene/engine.ts`**

- Ajustar constantes de fade de `#espectro`: `MARKET_FADE_IN_STOP = 2.70`, `MARKET_FADE_OUT_STOP = 3.30`, `MARKET_FADE_STOPS = 0.28` (exclusividade total com `#prisma` e `#teste`).
- Criar e rastrear com `this.track(...)` as duas `DataTexture` RGBA8 `NearestFilter` (`ruleDataTexture` e `testDataTexture`) a partir de `composeRuleAsciiData()` e `composeTestTimelineAsciiData()`.
- Adicionar os uniforms de `#prisma` e `uLabelMask` em `this.asciiParticles`, e os uniforms de `#teste` em `this.spectrumParticles`.
- Em `render`:
  - Amortecer `POINTER_TILT` em `#prisma`: calcular `prismaFocus = getFocus(PRISM_STOP)` (usando `getStopAnchor(this.progress)`) e escalar o giro do cursor por `1 - prismaFocus` (mantendo a superfície líquida e 100% do sopro `uState`).
  - Atualizar `uRuleRect` / `uRuleReveal` / `uRulePulse` (`stageStrength = narrow ? 0 : getFocus(PRISM_STOP)`) projetando `PRISM_FACE_CORNERS` em `z = 0` na câmera atual com `composePrismAsciiRect`.
  - Atualizar `uTestRect` / `uTestReveal` / `uTestMetrics` (`stageStrength = narrow ? 0 : getFocus(TEST_STOP)`, `isLive = !this.isReduced && stageStrength > 0.5 ? 1 : 0`) projetando `STOP_ANCHORS[TEST_STOP]` com `composeBeamAsciiRect`.
  - Em `updateRayLabelInstances`: quando `marks.opacity > 0.001`, renderizar as 40 moedas de `#espectro` como hoje; caso contrário, se `!this.narrowQuery.matches` e `#prisma` ou `#teste` estiverem ativos (`stageStrength > 0.001`), preencher os mesmos buffers `labelMaskGeometry` e `labelGeometry` com os micro-rótulos retos (`axis = (1, 0)`, `rayIndex = -1`) da parada ativa, aplicando o fator de revelação GSAP correspondente a cada rótulo!
  - Garantir `setStageReveal(patch)` aplicando os valores imediatamente (e marcando `this.needsRender = true; this.requestFrame()`), e respeitando `this.isReduced` (forçando estado completo estático quando reduzido).
- Remover `SceneStage`, `placeStage`, `stagePoint` e simplificar `SceneMarks` para `{ opacity, hover }`.

- [ ] **Step 2: Atualizar `app/components/PrismSceneCanvas.client.vue`**

- Guardar `pendingStageReveal: StageRevealPatch | null` para que qualquer chamada a `setStageReveal` antes do `import('~/utils/prism-scene/engine')` concluir seja aplicada na criação da `PrismScene`.
- Expor `{ flashRays, setStageReveal }` via `defineExpose`.

- [ ] **Step 3: Validar testes unitários do motor e shaders**

Run: `npx vitest run tests/stage-ascii.test.ts tests/ray-label-atlas.test.ts tests/prism-scene-shader.test.ts tests/prism-scene-model.test.ts`
Expected: PASS.

---

### Task 5: Coreografia GSAP em `index.vue`, limpeza dos overlays antigos, verificação no navegador e revisão final

**Files:**
- Modify: `app/pages/index.vue`
- Delete: `app/components/LandingRuleOverlay.vue`, `app/components/LandingTestTimeline.vue`, `app/utils/rule-illustration.ts`, `tests/rule-illustration.test.ts`, `docs/superpowers/specs/2026-12-07-landing-hud-illustrations-design.md`, `docs/superpowers/plans/2026-12-07-landing-hud-illustrations.md`

**Interfaces:**
- Consumes: `COMPLETE_STAGE_REVEAL`, `type StageRevealPatch` de `~/utils/prism-scene/stage-ascii`; `flashRays` e `setStageReveal` expostos em `PrismSceneCanvas.client.vue`.

- [ ] **Step 1: Atualizar `app/pages/index.vue` e remover os overlays obsoletos**

- Remover imports de `rule-illustration`, `SceneStage`, `<LandingRuleOverlay />`, `<LandingTestTimeline />`, `.landing-stage-art`, `stageArt`, `placeStageArt`, `stageOpacities`, `stageTransforms`.
- Atualizar `sceneCanvas` ref type para `{ flashRays: () => void; setStageReveal: (patch: StageRevealPatch) => void }`.
- Em `composeDetailTimeline`:
  - `case 'prisma'`: animar um objeto plano `ruleState = { ruleChart: 0, ruleRsi: 0, ruleEma: 0, ruleSignal: 0, rulePulse: 0 }` sincronizado com os chips da regra (`ruleChart` em `0.05s`, `ruleRsi` em `0.45s`, `ruleEma` em `0.89s`, `ruleSignal` em `1.1s`, `rulePulse` de `0 → 1` entre `1.25s..1.85s` com `flashRays()` em `1.83s`), chamando `sceneCanvas.value?.setStageReveal(ruleState)` no `onUpdate`.
  - `case 'teste'`: animar `testState = { testHistory: 0, testNow: 0, testDemo: 0, testOrders: 0 }` sincronizado com `Backtest` (`0.3s`), linha do passo (`0.6s`), `Experimento` (`1.05s`) e ordens Demo (`1.35s`), chamando `sceneCanvas.value?.setStageReveal(testState)` no `onUpdate`.
  - Em `handleReducedChange` / `setupScroll`: se `isReduced.value`, aplicar `sceneCanvas.value?.setStageReveal(COMPLETE_STAGE_REVEAL)` imediatamente.
- Apagar os 6 arquivos substituídos/obsoletos listados acima.

- [ ] **Step 2: Rodar suíte completa de testes e typecheck**

Run: `npm test`
Expected: Todos os testes passam (`0 failed`).

Run: `npm run typecheck`
Expected: Exit code `0`, zero erros de TypeScript/Vue.

- [ ] **Step 3: Verificação visual real no navegador embutido do Orca**

- Subir `npm run dev` em background, abrir `/` no navegador embutido do Orca (`1440×900` e `1024×768`).
- Navegar para `#prisma`, `#espectro` e `#teste`, capturar screenshots e inspecionar visualmente com `read_file`:
  - Em `#prisma`: gráfico ASCII esculpido dentro do triângulo com borda de cromo visível em volta, curvas suaves (Preço, EMA ciano, Bollinger lilás, RSI 30 e limão), micro-rótulos ópticos legíveis com recorte limpo (`EMA(50)`, `RSI(14)`, `30`, `COMPRA`), zero sobreposição com o texto à esquerda e sopro do cursor ativo.
  - Em `#espectro`: zero regressão nas 40 etiquetas das moedas e no cartão de vidro sob o cursor.
  - Em `#teste`: feixe dividido pela fenda vertical `AGORA`, passado dessaturado com candles ASCII e `*` de backtest, Demo colorida viva com ondas de ordem e micro-rótulos ópticos (`BACKTEST`, `AGORA`, `DEMO`), sem vazamento das moedas de `#espectro`.
  - Conferir `console` do navegador com zero erros/warnings WebGL.

- [ ] **Step 4: Revisão independente do branch (`requesting-code-review`), correções TDD se houver, commit e push na `main`**

- Despachar subagente revisor independente com o diff, a spec e o Review Focus.
- Resolver eventuais achados Critical/Important via TDD, re-rodar `npm test` e `npm run typecheck`.
- Commitar apenas os arquivos desta entrega (preservando intocados `app/utils/scramble-alphabets.ts` e `tests/scramble-alphabets.test.ts` que já estavam modificados no working tree) e enviar `git push origin main` conforme `AGENTS.md`.
