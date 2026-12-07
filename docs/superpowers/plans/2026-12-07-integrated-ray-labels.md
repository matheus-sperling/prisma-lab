# Integrated Ray Coin Labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrar visual e fisicamente os textos das moedas destacadas (maiores altas e quedas) diretamente no leque de luz ASCII em WebGL — abrindo um canal óptico limpo na grade de glifos do espectro, renderizando os caracteres como luz no próprio canvas com cor do raio, pulso sincronizado aos candles e o mesmo sopro do cursor — e remover os rótulos HTML flutuantes com sublinhado.

**Architecture:** A matemática de posicionamento sem colisão em 3 faixas escalonadas (`composeRayLabelLayout`) fica pura em `app/utils/prism-scene/model.ts`. A formatação pt-BR, o mapeamento UV 8×8 e a rasterização do atlas de 2 canais (núcleo nítido em R + halo óptico suave em G) em `Geist Mono` ficam isolados em `app/utils/prism-scene/ray-label-atlas.ts`. O shader `SPECTRUM_PARTICLE_VERTEX` recebe até 6 cápsulas rotacionadas para abrir o canal limpo (dissolvendo glifos vizinhos em pontos decrescentes) e conectar as pontas do raio ao texto, enquanto `LABEL_GLYPH_VERTEX`/`LABEL_GLYPH_FRAGMENT` desenham os caracteres instanciados em `AdditiveBlending` dentro da cena, antes do véu, com sopro (`uState`) e brilho sincronizado aos candles (`uCandleData`).

**Tech Stack:** TypeScript, Three.js (`InstancedBufferGeometry`, `CanvasTexture`, `ShaderMaterial`, GLSL ES 1.00), Vue 3 / Nuxt 4, Vitest.

**Spec:** Solicitação direta do usuário com captura de referência (substituir rótulos HTML soltos sobre o leque ASCII por tipografia óptica integrada ao feixe de luz).

## Global Constraints

- Nomes de código em inglês sem contrações (`percent`, `quantity`, `database`), comentários e textos de tela em português do Brasil (`AGENTS.md`).
- Shaders do Three.js em GLSL ES 1.00: sem `#version`, sem `out vec4`, sem `fwidth`, sem palavras reservadas do GLSL como nome de variável (`tests/prism-scene-shader.test.ts`).
- Zero import de `three` ou DOM em `app/utils/prism-scene/model.ts` e nas funções puras de `app/utils/prism-scene/ray-label-atlas.ts`.
- O cartão de inspeção no hover (`.landing-ray-card`) permanece em DOM na `app/pages/index.vue`, funcionando sem regressão.
- Com `prefers-reduced-motion: reduce`, os rótulos permanecem nítidos e imóveis no canal óptico (sem sopro nem pulsação).
- Validações obrigatórias antes do push na `main`: `npm test` e `npm run typecheck`, além de inspeção visual no navegador embutido do Orca.

## Review Focus

- **Raios adjacentes no topo das variações (ex.: 4 moedas seguidas):** cápsulas rotacionadas nunca podem se sobrepor; `composeRayLabelLayout` verifica OBB com SAT e desloca para outra faixa ou omite se impossível.
- **Símbolos longos ou com dígitos no portfólio (`MARSCOIN`, `USD1`, `U`, variações acima de 100%):** todos os caracteres existem no atlas 8×8 e cabem no limite de `24` glifos por rótulo.
- **Inversão de eixo Y entre CSS (y para baixo) e WebGL buffer (y para cima) + `flipY = true` do `CanvasTexture`:** ângulo da cápsula, vetor `up` do quad e coordenadas V do atlas precisam concordar sem espelhar letras nem desalinhar o recorte do feixe.
- **Carregamento tardio da fonte `Geist Mono Variable`:** o atlas nasce imediatamente e se reconstrói quando `document.fonts` conclui o carregamento, protegido contra `discard()` anterior à resolução da promise.
- **Saída da parada do espectro e telas estreitas (`<= 720px`):** `uLabelMetrics[i].z` zera e `instanceCount` vai a `0` para nunca deixar buracos escuros fantasmas no feixe nem rótulos soltos sobre texto mobile.

---

### Task 1: Layout de cápsulas sem colisão em `model.ts`

**Files:**
- Modify: `app/utils/prism-scene/model.ts`
- Test: `tests/prism-scene-model.test.ts`

**Interfaces:**
- Consumes: `getBeamWorldDistance` em `app/utils/prism-scene/model.ts`.
- Produces: `MAX_RAY_LABELS`, `RayLabelCandidate`, `RayLabelLayoutOptions`, `RayLabelPlacement`, `composeRayLabelLayout(candidates, options): RayLabelPlacement[]`.

- [ ] **Step 1: Escrever testes falhando em `tests/prism-scene-model.test.ts`** cobrindo:
  - posicionamento escalonado em 3 faixas ao longo dos raios com `centerX`, `centerY`, `angle` (sempre legível da esquerda para a direita) e `worldDistance` exato via `getBeamWorldDistance`;
  - prevenção de sobreposição quando 4 raios consecutivos muito próximos são candidatos (nenhum par de caixas rotacionadas se cruza);
  - respeito às margens da tela (à direita do véu de texto `minLeftFraction`, antes da barra lateral `rightMarginPx`, dentro de `edgeMarginPx` no topo/base);
  - omissão limpa quando nenhum posicionamento válido cabe sem colisão ou dentro da tela.
- [ ] **Step 2: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar falha por ausência de `composeRayLabelLayout`.
- [ ] **Step 3: Implementar `MAX_RAY_LABELS` e `composeRayLabelLayout` em `app/utils/prism-scene/model.ts`** usando SAT 2D para retângulos orientados com margem de segurança.
- [ ] **Step 4: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar tudo verde.

---

### Task 2: Atlas óptico de 2 canais e composição tipográfica em `ray-label-atlas.ts`

**Files:**
- Create: `app/utils/prism-scene/ray-label-atlas.ts`
- Test: `tests/ray-label-atlas.test.ts`

**Interfaces:**
- Consumes: `MAX_RAY_LABELS`, `Color` de `app/utils/prism-scene/model.ts`.
- Produces: `RAY_LABEL_ATLAS_COLUMNS`, `RAY_LABEL_ATLAS_ROWS`, `RAY_LABEL_ATLAS_CELL_PX`, `RAY_LABEL_FONT_SIZE_PX`, `RAY_LABEL_CAPSULE_HEIGHT_PX`, `RAY_LABEL_HORIZONTAL_PADDING_PX`, `MAX_GLYPHS_PER_LABEL`, `MAX_LABEL_GLYPH_INSTANCES`, `RayLabelGlyphTone`, `RayLabelGlyphEntry`, `RayLabelGlyphPlacement`, `composeRayLabelText`, `getRayLabelGlyphEntry`, `composeRayLabelGlyphs`, `getRayLabelInk`, `renderRayLabelAtlasCanvas`.

- [ ] **Step 1: Escrever testes falhando em `tests/ray-label-atlas.test.ts`** cobrindo:
  - formatação pt-BR (`DOGE`, `7.19` -> `DOGE` + `↑ 7,19%`; `-5.3` -> `↓ 5,30%`; `0` -> `↑ 0,00%`);
  - presença no atlas de todos os caracteres de `PORTFOLIO` (incluindo `MARSCOIN`, `USD1`, `U`) e dígitos/símbolos (`↑↓,%+-·.`), com UVs válidos em `[0, 1]`, sem sobreposição entre células e com inversão correta para `flipY = true`;
  - centralização de `composeRayLabelGlyphs` em torno de `offsetAlong = 0`, `revealOrder` crescente de `0` a `1`, e `capsuleWidthPx` maior que `totalWidthPx`;
  - cores luminosas em `getRayLabelInk` (ativo tingido pela cor do raio, alta em verde luminoso, queda em vermelho luminoso).
- [ ] **Step 2: Rodar `npx vitest run tests/ray-label-atlas.test.ts`** e confirmar falha.
- [ ] **Step 3: Implementar `app/utils/prism-scene/ray-label-atlas.ts`** com toda a lógica pura + `renderRayLabelAtlasCanvas` gerando `512 × 512` (R = glifo nítido, G = halo suave via `shadowBlur`).
- [ ] **Step 4: Rodar `npx vitest run tests/ray-label-atlas.test.ts`** e confirmar tudo verde.

---

### Task 3: Shaders de abertura de canal óptico e caracteres luminosos em `shaders.ts`

**Files:**
- Modify: `app/utils/prism-scene/shaders.ts`
- Test: `tests/prism-scene-shader.test.ts`

**Interfaces:**
- Consumes: `BEAM_PULSE_BLOCK`, `BEAM_PULSE_SPEED`, `CANDLE_SLOTS`, `MAX_RAY_LABELS` de `app/utils/prism-scene/model.ts`.
- Produces: atualização de `SPECTRUM_PARTICLE_VERTEX` (`uLabelRects`, `uLabelMetrics`, recorte por cápsula + ponte do raio) e novos `LABEL_GLYPH_VERTEX`, `LABEL_GLYPH_FRAGMENT`.

- [ ] **Step 1: Escrever testes falhando em `tests/prism-scene-shader.test.ts`** verificando:
  - `SPECTRUM_PARTICLE_VERTEX` declara `uLabelRects` e `uLabelMetrics`, aplica `labelClear` e `labelBridge`, sem palavras reservadas nem sintaxe GLSL 3;
  - `LABEL_GLYPH_VERTEX` e `LABEL_GLYPH_FRAGMENT` existem, seguem GLSL 1, não usam palavras reservadas nem redeclaram `position`/`uv`, declaram uniforms (`uState`, `uCandleData`, `uGrid`, `uResolution`, `uCell`, `uScatterAmount`, `uTime`, `uRayCount`, `uAtlas`) e attributes instanciados (`aHome`, `aAxis`, `aSize`, `aUvRect`, `aInk`, `aPulse`).
- [ ] **Step 2: Rodar `npx vitest run tests/prism-scene-shader.test.ts`** e confirmar falha.
- [ ] **Step 3: Atualizar `SPECTRUM_PARTICLE_VERTEX` e adicionar `LABEL_GLYPH_VERTEX` + `LABEL_GLYPH_FRAGMENT` em `app/utils/prism-scene/shaders.ts`**.
- [ ] **Step 4: Rodar `npx vitest run tests/prism-scene-shader.test.ts`** e confirmar tudo verde.

---

### Task 4: Integrar malha instanciada no `PrismScene` e limpar rótulos DOM da landing

**Files:**
- Modify: `app/utils/prism-scene/engine.ts`
- Modify: `app/components/PrismSceneCanvas.client.vue`
- Modify: `app/pages/index.vue`

**Interfaces:**
- Consumes: `composeRayLabelLayout`, `MAX_RAY_LABELS` de `model.ts`; helpers e `renderRayLabelAtlasCanvas` de `ray-label-atlas.ts`; `LABEL_GLYPH_VERTEX`, `LABEL_GLYPH_FRAGMENT` de `shaders.ts`.
- Produces: `SceneMarks` simplificado (`{ opacity: number; hover: SceneMark | null }`), renderização WebGL dos rótulos no `PrismScene` com sopro, pulso de candles, destaque de hover e descarte completo em `discard()`.

- [ ] **Step 1: Atualizar `engine.ts`**:
  - guardar `rayChangeValues` em `setRayChanges`;
  - estender `rayLines` para 8 floats por raio (`x1, y1, distance1, depth1, x2, y2, distance2, depth2`);
  - criar `buildRayLabels()` com `InstancedBufferGeometry`, `CanvasTexture` mipmapped (`LinearMipmapLinearFilter` + anisotropia), recarga assíncrona após `document.fonts`, `renderOrder = LIGHT_RENDER_ORDER + 1`, `AdditiveBlending`, participando de `glyphMaterials` e `animated`;
  - em `placeMarks()`, rodar `composeRayLabelLayout`, atualizar `uLabelRects`/`uLabelMetrics` no `spectrumParticles` (convertendo CSS y-down para buffer y-up) e preencher os buffers instanciados dos caracteres com reveal suave ao longo do raio e foco de hover;
  - descartar textura e geometria corretamente em `discard()`.
- [ ] **Step 2: Limpar `app/pages/index.vue` e atualizar comentários em `PrismSceneCanvas.client.vue`**:
  - remover os `<span>` `.landing-mark`, refs/constantes de rótulo DOM e CSS obsoleto (`.landing-mark`, `.landing-mark::after`, `.landing-mark-asset`), preservando `.landing-ray-card`, `.landing-mark-dot` e `.is-up`/`.is-down`.
- [ ] **Step 3: Rodar `npm test` e `npm run typecheck`** e confirmar 100% verde.

---

### Task 5: Verificação visual real no navegador embutido do Orca, refino e encerramento

**Files:**
- Ajustes finos de proporção, brilho, halo ou espaçamento em `ray-label-atlas.ts`, `shaders.ts` ou `engine.ts` conforme o que a captura real revelar.

- [ ] **Step 1: Subir o servidor de desenvolvimento (`npm run dev`) e capturar a parada `#espectro` via `orca` browser** (com dados reais/mockados visíveis e em desktop + hover).
- [ ] **Step 2: Inspecionar a screenshot em tela cheia e crop próximo ao leque** — conferir legibilidade, recorte dos glifos ASCII, ponte de entrada/saída do raio, alinhamento do ângulo, cores, contraste com a legenda esquerda e comportamento no hover. Refinar se qualquer detalhe estiver abaixo do excelente.
- [ ] **Step 3: Rodar `npm test` e `npm run typecheck`** após qualquer ajuste final (`verification-before-completion`).
- [ ] **Step 4: Revisão do diff (`requesting-code-review`)** e commit + push na `main` conforme `AGENTS.md`.
