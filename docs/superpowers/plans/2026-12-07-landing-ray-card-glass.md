# Cartão de Vidro "Prisma Lapidado" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o cartão flutuante `.landing-ray-card` na parada `#espectro` da landing pelo cartão de vidro fumê lapidado ("Prisma Lapidado"), com feixe espectral espelhável, ícone/nome/posição da moeda, minigráfico enriquecido com faixa Mín/Máx de 24 h e proteção contra corte nas bordas da tela.

**Architecture:** A lógica pura e testável fica em dois módulos sem dependência de DOM/Vue: `app/utils/sparkline.ts` (estendido com `composeSparklineGeometry`) e `app/utils/ray-card.ts` (parsing de `LiveTicker` com `high`/`low`, resolução da faixa `Mín`/`Máx` e posicionamento com flip horizontal e clamping vertical). `app/composables/useLiveTickers.ts` consome `composeLiveTicker` para ler `high`/`low` já presentes nos payloads da Binance, e `app/pages/index.vue` renderiza o cartão de vidro fumê reusando `CoinAvatar` e atualizando transform + `.is-flipped` diretamente no nó DOM em `handleSceneMarks`.

**Tech Stack:** Nuxt 4, Vue 3, TypeScript, CSS moderno (`color-mix(in oklab, ...)`, `backdrop-filter`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-landing-ray-card-glass-design.md`

## Global Constraints

- Nomes de código, tipos, funções e classes CSS em inglês, sem contrações (`AGENTS.md`); comentários, textos de tela e mensagens de commit em pt-BR.
- Zero requisições de rede extras: usar somente dados de `PORTFOLIO`, `public/coins/*.webp`, `getPrismColor`, `useLiveTickers` (`@miniTicker` e `ticker/24hr?type=MINI`) e `useHourlyCandles`.
- Zero reatividade do Vue por quadro em `handleSceneMarks` (posição e classe `.is-flipped` aplicadas diretamente no nó DOM).
- Nunca inventar números ou faixas quando ticker ou candles ainda não chegaram; reservar altura para evitar salto visual (`CLS = 0`).
- Manter contraste WCAG ≥ 4.5:1 sobre os raios ASCII em movimento e respeitar `prefers-reduced-motion: reduce`.
- Validações obrigatórias antes do commit/push na `main`: `npm test`, `npm run typecheck`, inspeção visual no navegador real e revisão de código.

## Review Focus

- **Nomes longos no portfólio** (ex.: `Artificial Superintelligence Alliance`, `#33`): o cartão tem largura fixa (`15.25rem`) e trunca o nome em 1 linha (`text-overflow: ellipsis`, `min-width: 0`) sem comprimir a variação `%`.
- **Série parada (`min === max`) ou com valor não-finito nos candles** (ex.: stablecoins): `composeSparklineGeometry` centraliza a linha sem produzir `NaN` e devolve `null` para séries curtas ou não-finitas.
- **Cartão perto das 4 bordas da janela (direita, esquerda, topo sob `.landing-topbar` e rodapé)**: `composeRayCardPlacement` espelha para a esquerda perto da borda direita mantendo `x >= edgeMargin`, respeita `topMargin` e `edgeMargin` verticais e não inverte os limites em telas baixas.
- **Payload parcial/inválido da Binance (`high`/`low` ausentes, `<= 0`, `NaN` ou `high < low`)**: `composeLiveTicker` preserva `price` e `changePercent` válidos com `high: null, low: null`; `getRayRange` só usa fallback dos candles com ≥ 2 fechamentos positivos finitos.
- **Estados transitórios (antes de ticker ou candles) e `prefers-reduced-motion`**: cavidade do gráfico mantém altura fixa sem salto, textos honestos (`Conectando…` / `Aguardando`), e transições de movimento desligam em `prefers-reduced-motion: reduce`.

---

### Task 1: Geometria completa do minigráfico em `app/utils/sparkline.ts`

**Files:**
- Modify: `app/utils/sparkline.ts`
- Test: `tests/sparkline.test.ts`

**Interfaces:**
- Produces:
  - `export interface SparklinePoint { x: number; y: number }`
  - `export interface SparklineGeometry { linePath: string; areaPath: string; openY: number; lastPoint: SparklinePoint }`
  - `export function composeSparklineGeometry(values: readonly number[], width: number, height: number, paddingX = 2, paddingY = 4): SparklineGeometry | null`
  - Mantém `composeSparklinePath(values, width, height, padding = 1): string` intacto.

- [ ] **Step 1: Escrever os testes falhando em `tests/sparkline.test.ts`**

Adicionar um bloco `describe('geometria completa do minigráfico', ...)` verificando:
- série `[1, 3, 2]` em `width = 10, height = 10, paddingX = 0, paddingY = 0`:
  - `linePath === 'M0.0 10.0 L5.0 0.0 L10.0 5.0'`
  - `areaPath === 'M0.0 10.0 L5.0 0.0 L10.0 5.0 L10.0 9.0 L0.0 9.0 Z'` (base em `height - 1`)
  - `openY === 10`
  - `lastPoint` igual a `{ x: 10, y: 5 }`
- série parada `[1, 1, 1]` em `width = 20, height = 10, paddingX = 2, paddingY = 2`:
  - `openY === 5`, `lastPoint` igual a `{ x: 18, y: 5 }`, sem `NaN` em `linePath` nem `areaPath`.
- séries inválidas (`[2]`, `[]`, `[1, Number.NaN, 2]`, `[1, Number.POSITIVE_INFINITY]`): retorna `null`.

- [ ] **Step 2: Rodar o teste e confirmar falha**

Run: `npx vitest run tests/sparkline.test.ts`
Expected: FAIL indicando que `composeSparklineGeometry` não existe.

- [ ] **Step 3: Implementar `composeSparklineGeometry` em `app/utils/sparkline.ts`**

Validar `values.length >= 2` e todos os valores finitos (`Number.isFinite`). Calcular os pontos `(x, y)` com `paddingX`/`paddingY` (série parada no meio `height / 2`), montar `linePath`, fechar `areaPath` até `baselineY = Math.max(0, height - 1)` da última até a primeira coordenada `x`, e devolver `{ linePath, areaPath, openY, lastPoint }`. Manter `composeSparklinePath` com o comportamento atual.

- [ ] **Step 4: Rodar os testes e confirmar tudo verde**

Run: `npx vitest run tests/sparkline.test.ts`
Expected: PASS (todos os testes de `sparkline.test.ts`).

---

### Task 2: Lógica pura de cotação 24 h, faixa Mín/Máx e posicionamento do cartão (`app/utils/ray-card.ts` + `useLiveTickers.ts`)

**Files:**
- Create: `app/utils/ray-card.ts`
- Modify: `app/composables/useLiveTickers.ts`
- Test: `tests/ray-card.test.ts`

**Interfaces:**
- Produces (em `app/utils/ray-card.ts` e re-exportado onde aplicável):
  - `export interface LiveTicker { price: number; changePercent: number; high: number | null; low: number | null }`
  - `export interface RayRange { low: number; high: number }`
  - `export interface RayCardPlacementInput { cursorX: number; cursorY: number; cardWidth: number; cardHeight: number; layerWidth: number; layerHeight: number; offsetX?: number; edgeMargin?: number; topMargin?: number }`
  - `export interface RayCardPlacement { x: number; y: number; isFlipped: boolean }`
  - `export function composeLiveTicker(price: number, open: number, high?: number, low?: number): LiveTicker | null`
  - `export function getRayRange(ticker: LiveTicker | null | undefined, closes?: readonly number[]): RayRange | null`
  - `export function composeRayCardPlacement(input: RayCardPlacementInput): RayCardPlacement`

- [ ] **Step 1: Escrever os testes falhando em `tests/ray-card.test.ts`**

Cobrir:
- `composeLiveTicker`:
  - preço `110`, abertura `100`, máxima `120`, mínima `95` → `{ price: 110, changePercent: 10, high: 120, low: 95 }`.
  - preço/abertura inválidos (`0`, `-1`, `NaN`) → `null`.
  - `high`/`low` ausentes, `NaN`, `<= 0` ou inconsistentes (`high < low`) → mantém `price` e `changePercent` válidos com `{ high: null, low: null }`.
- `getRayRange`:
  - prioriza `ticker.low` e `ticker.high` quando presentes e válidos;
  - cai no `min`/`max` dos fechamentos dos candles quando `ticker.low`/`high` forem `null` e houver ≥ 2 fechamentos positivos finitos;
  - devolve `null` quando ticker e candles não têm faixa válida (inclui candles com apenas 1 ponto ou `NaN`).
- `composeRayCardPlacement`:
  - centro da tela (`cursorX: 500, cursorY: 400`, cartão `244×190`, camada `1440×900`): `isFlipped: false`, `x: 518`, `y: 400`.
  - perto da borda direita (`cursorX: 1250`, cartão `244×190`, camada `1440×900`): `isFlipped: true`, `x: 988` (`1250 - 244 - 18`).
  - borda direita em camada estreita onde o flip jogaria `x < edgeMargin`: garante `x >= edgeMargin`.
  - perto do topo (`cursorY: 40`, cartão `244×190`, `topMargin: 76`): `y` preso em `76 + 95 = 171` (nunca invade a barra superior).
  - perto do rodapé (`cursorY: 880`, cartão `244×190`, camada `1440×900`, `edgeMargin: 16`): `y` preso em `900 - 16 - 95 = 789`.
  - janela muito baixa (`layerHeight: 200`, cartão `244×190`, `topMargin: 76`, `edgeMargin: 16`): não inverte limites e devolve `y` finito centrado com segurança (`>= cardHeight / 2`).

- [ ] **Step 2: Rodar o teste e confirmar falha**

Run: `npx vitest run tests/ray-card.test.ts`
Expected: FAIL porque `app/utils/ray-card.ts` ainda não existe.

- [ ] **Step 3: Implementar `app/utils/ray-card.ts` e conectar em `app/composables/useLiveTickers.ts`**

- Criar `app/utils/ray-card.ts` com `LiveTicker`, `RayRange`, `RayCardPlacementInput`, `RayCardPlacement`, `composeLiveTicker`, `getRayRange` e `composeRayCardPlacement` (padrões `offsetX = 18`, `edgeMargin = 16`, `topMargin = 76`).
- Em `app/composables/useLiveTickers.ts`, re-exportar `type { LiveTicker }` de `~/utils/ray-card` e usar `composeLiveTicker` em `seed` (`item?.lastPrice`, `item?.openPrice`, `item?.highPrice`, `item?.lowPrice`) e em `socket.onmessage` (`data.c`, `data.o`, `data.h`, `data.l`).

- [ ] **Step 4: Rodar os testes e confirmar tudo verde**

Run: `npx vitest run tests/ray-card.test.ts`
Expected: PASS (todos os testes de `ray-card.test.ts`).

---

### Task 3: Novo cartão de vidro "Prisma Lapidado" em `app/pages/index.vue`

**Files:**
- Modify: `app/pages/index.vue` (script de `rayCoins`/`hoveredCoin`/`handleSceneMarks`, template de `.landing-ray-card` e CSS scoped `.landing-ray-card*`)

**Interfaces:**
- Consumes:
  - `composeSparklineGeometry` de `~/utils/sparkline`
  - `composeRayCardPlacement`, `getRayRange` de `~/utils/ray-card`
  - `getPrismColor` de `~/utils/prism-scene/model`
  - `CoinAvatar` (auto-importado de `app/components/CoinAvatar.vue`)

- [ ] **Step 1: Ler `craft-floor.md` do Impeccable antes de editar UI**

Ler `C:\Users\Matheus\.claude\plugins\marketplaces\impeccable\.agents\skills\impeccable\reference\craft-floor.md` para garantir piso de qualidade e zero regressões visuais/a11y.

- [ ] **Step 2: Atualizar script de `app/pages/index.vue`**

- Em `rayCoins`: incluir `name: coin.name`, `rank: coin.rank`, e `rayColorRgb` calculado uma única vez via `getPrismColor(index / (PORTFOLIO.length - 1))` no formato `"R G B"`.
- Ajustar dimensões do sparkline para a cavidade (`SPARKLINE_WIDTH = 210`, `SPARKLINE_HEIGHT = 38`).
- Em `hoveredCoin`: retornar `...coin`, `ticker`, `isDown` (`!!ticker && ticker.changePercent < 0`), `sparkline: closes ? composeSparklineGeometry(closes, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, 4) : null`, e `range: getRayRange(ticker, closes)`.
- Em `handleSceneMarks`: usar `composeRayCardPlacement({ cursorX: hover.x, cursorY: hover.y, cardWidth: card.offsetWidth, cardHeight: card.offsetHeight, layerWidth: layer.clientWidth, layerHeight: layer.clientHeight })`, atualizar `card.style.transform` e `card.classList.toggle('is-flipped', placement.isFlipped)`.

- [ ] **Step 3: Atualizar template e CSS scoped do cartão em `app/pages/index.vue`**

Implementar o layout **C · Prisma Lapidado** conforme a spec:
- Raiz `<article ref="hoverCard" class="landing-ray-card" :class="{ 'is-shown': !!hoveredCoin }" :style="hoveredCoin ? { '--ray-rgb': hoveredCoin.rayColorRgb } : undefined">`.
- Cabeçalho com `<CoinAvatar :asset="hoveredCoin.asset" small />`, par `<strong>{{ hoveredCoin.asset }}</strong><span>/USDT</span>` e badge `#{{ hoveredCoin.rank }}`.
- Bloco de métricas com preço em `Geist` tabular + nome completo truncado à esquerda, e variação (`↑`/`↓` + `%` + `em 24 h`) à direita; enquanto `ticker` não chega, exibe estado honesto `Conectando…` reservando a altura.
- Cavidade escurecida (`.landing-ray-card-well`) com SVG de altura fixa (`38px`) contendo `<defs><linearGradient>`, linha tracejada de abertura (`openY`), área em degradê, linha principal e marcador de ponto atual (halo + núcleo), além da linha `Mín` / `Máx` logo abaixo quando `range` existe (e placeholder discreto enquanto candles carregam, sem salto).
- Rodapé com ponto luminoso + `Ao vivo` (ou `Aguardando` sem ticker) à esquerda e `Binance` à direita.
- CSS com `color-mix(in oklab, #0a0b0e 78%, transparent)`, `backdrop-filter: blur(24px) saturate(1.4)`, `isolation: isolate`, feixe vertical de `2px` em `::before` espelhado em `.is-flipped`, largura fixa `15.25rem`, contraste ≥ 4.5:1 e respeito a `@media (prefers-reduced-motion: reduce)` / `.is-reduced`.

- [ ] **Step 4: Rodar testes unitários e typecheck**

Run: `npm test` e `npm run typecheck`
Expected: ambos passam com código 0 e zero erros.

---

### Task 4: Inspeção visual real no navegador, revisão de código, commit e push na `main`

**Files:**
- Verify: `app/pages/index.vue`, `app/utils/sparkline.ts`, `app/utils/ray-card.ts`, `app/composables/useLiveTickers.ts`, `tests/sparkline.test.ts`, `tests/ray-card.test.ts`

- [ ] **Step 1: Verificar visualmente no navegador real**

Subir o servidor local (`npm run dev`), navegar até `/#espectro` e capturar/inspecionar:
- hover num raio em alta e num raio em queda;
- hover perto da borda direita (confirmando `.is-flipped` com feixe na direita);
- hover perto do topo e do rodapé (confirmando clamping sem invadir `.landing-topbar` nem cortar embaixo);
- moeda de nome longo (ex.: `FET` / `Artificial Superintelligence Alliance`) confirmando truncamento limpo.
Corrigir qualquer ajuste fino encontrado antes de prosseguir.

- [ ] **Step 2: Despachar revisão de código somente leitura (`requesting-code-review`)**

Revisar o diff completo contra a spec, `AGENTS.md` e o bloco Review Focus; aplicar correções se surgirem achados reais.

- [ ] **Step 3: Validação final (`verification-before-completion`), commit e push na `main`**

Rodar `npm test` e `npm run typecheck` após o último ajuste, verificar `git status` e `git diff`, commitar apenas os arquivos da tarefa (incluindo spec e plano) com mensagem clara em pt-BR (`feat: ...`) e fazer `git push origin main`, avisando o usuário que o push dispara a publicação automática.
