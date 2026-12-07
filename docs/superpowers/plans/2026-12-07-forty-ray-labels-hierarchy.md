# 40 Moedas com Hierarquia no Feixe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar todas as 40 moedas da carteira integradas ao leque de luz ASCII em WebGL com hierarquia visual clara — as 6 maiores altas/quedas em destaque completo (`SIGLA ↑ X,XX%`) e as outras 34 com a sigla mais sutil espalhada ao longo de todo o feixe — sem escurecer textos no hover e mantendo custo O(1) por partícula na GPU.

**Architecture:** Substitui o loop de 6 cápsulas em `SPECTRUM_PARTICLE_VERTEX` por uma textura de máscara (`labelMaskTarget`) renderizada em uma única chamada instanciada (`LABEL_MASK_VERTEX`/`LABEL_MASK_FRAGMENT`, até 40 cápsulas com `MaxEquation` gravando `clearAmount`, `bridgeAmount` e o eixo do raio). Em `model.ts`, `composeRayLabelLayout` passa a aceitar prioridade (`tier: 'featured' | 'secondary'`), alocando primeiro os 6 destaques em 3 faixas nobres e depois as 34 secundárias numa distribuição coprima em 8 colunas (`(index * 5) % 8`) com teste SAT 2D sem colisão. Em `ray-label-atlas.ts`, o mesmo atlas 8×8 de 2 canais compõe rótulos completos (`featured`, `13.5px`) ou só a sigla (`secondary`, `10.5px`, mais tingida pela cor prismática do raio), com `getRayLabelEmphasis` garantindo que nenhum texto escurece quando o cursor passa em outro raio.

**Tech Stack:** TypeScript, Three.js (`WebGLRenderTarget`, `InstancedBufferGeometry`, `CustomBlending`/`MaxEquation`, GLSL ES 1.00), Vitest.

**Spec:** Escolha explícita do usuário ("40 moedas com hierarquia" + "não tem por que os textos escurecerem ao passar o mouse por cima").

## Global Constraints

- Nomes de código em inglês sem contrações (`percent`, `quantity`, `database`, `character`/`glyph`), comentários e textos de tela em português (`AGENTS.md`).
- Shaders em GLSL ES 1.00: sem `#version`, sem `out vec4`, sem `fwidth`, sem palavras reservadas do GLSL.
- Zero import de `three` ou DOM em `app/utils/prism-scene/model.ts` e nas funções puras de `app/utils/prism-scene/ray-label-atlas.ts`.
- Passar o cursor sobre qualquer raio nunca escurece os textos das outras moedas; apenas o raio sob o cursor ganha destaque adicional.
- Validações obrigatórias antes do push na `main`: `npm test`, `npm run typecheck`, inspeção visual no navegador embutido do Orca e revisão de código.

## Review Focus

- **Encaixe das 40 moedas na câmera real da parada `#espectro` (`CAMERA_KEYFRAMES[3]` em `1440×900`):** todas as 40 (ou praticamente todas dentro da tela) devem se posicionar sem nenhuma colisão de OBB, inclusive os raios inferiores que saem pela base à direita.
- **Prioridade dos 6 destaques:** as 6 maiores altas/quedas são alocadas antes das 34 secundárias para nunca serem deslocadas ou omitidas por uma sigla comum.
- **Escala `MaxEquation` na máscara (`labelMaskTarget`):** `clearColor` zerado `(0, 0, 0, 0)`, eixo codificado em `[0.05, 0.95]` apenas onde `bridge > 0.004` para preservar a direção exata ao decodificar no `SPECTRUM_PARTICLE_VERTEX`.
- **Budget de instâncias:** `MAX_LABEL_GLYPH_INSTANCES = 400` comporta confortavelmente 6 destaques completos + todas as 34 siglas (incluindo `MARSCOIN`), com recorte seguro se algum texto sintético ultrapassar.
- **Saída da parada do espectro e telas estreitas (`<= 720px`):** limpa `labelMaskTarget` e zera `instanceCount = 0` para não deixar vestígios escuros no feixe.

---

### Task 1: Layout de até 40 rótulos com hierarquia em `model.ts`

**Files:**
- Modify: `app/utils/prism-scene/model.ts`
- Test: `tests/prism-scene-model.test.ts`

**Interfaces:**
- Produces: `MAX_RAY_LABELS = 40`, `RayLabelTier = 'featured' | 'secondary'`, `RayLabelCandidate` com `tier`, `height`, e `composeRayLabelLayout(candidates, options)` que aloca `featured` primeiro (3 faixas) e `secondary` depois (8 colunas com passo coprimo `(index * 5) % 8`), sem colisões SAT.

- [ ] **Step 1: Escrever testes falhando em `tests/prism-scene-model.test.ts`** cobrindo:
  - projeção real das 40 moedas na câmera de `CAMERA_KEYFRAMES[3]` em `1440×900` (6 destaques + 34 secundárias): todas as 6 destacadas entram, ampla cobertura das 40 sem nenhuma colisão entre cápsulas;
  - prioridade estrita: um candidato `featured` ganha posição mesmo quando precedido por um `secondary` no mesmo raio;
  - respeita `MAX_RAY_LABELS = 40` e devolve `[]` em dimensões inválidas.
- [ ] **Step 2: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar falha.
- [ ] **Step 3: Atualizar `MAX_RAY_LABELS` e `composeRayLabelLayout` em `app/utils/prism-scene/model.ts`**.
- [ ] **Step 4: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar tudo verde.

---

### Task 2: Formatação hierárquica, cor e ênfase em `ray-label-atlas.ts`

**Files:**
- Modify: `app/utils/prism-scene/ray-label-atlas.ts`
- Test: `tests/ray-label-atlas.test.ts`

**Interfaces:**
- Consumes: `MAX_RAY_LABELS`, `RayLabelTier`, `Color` de `model.ts`.
- Produces: constantes de tamanho/cápsula para `featured` (`13.5px`) e `secondary` (`10.5px`), `MAX_LABEL_GLYPH_INSTANCES = 400`, `composeRayLabelGlyphs(asset, changePercent, advancePx, tier)`, `getRayLabelInk(tone, rayColor, tier)`, `getRayLabelEmphasis(isHovered, tier)`.

- [ ] **Step 1: Escrever testes falhando em `tests/ray-label-atlas.test.ts`** cobrindo:
  - `tier = 'secondary'` gera só os glifos da sigla (sem variação `%`), com cápsula mais estreita que `featured`;
  - `getRayLabelEmphasis(isHovered, tier)` nunca escurece rótulos fora do hover, mantém `featured` em `opacityScale = 1`, `secondary` mais sutil em repouso (`~0.64`) e acendendo para `1` quando o cursor passa em cima;
  - `getRayLabelInk('asset', rayColor, 'secondary')` puxa mais para a cor prismática do raio do que `featured`.
- [ ] **Step 2: Rodar `npx vitest run tests/ray-label-atlas.test.ts`** e confirmar falha.
- [ ] **Step 3: Atualizar `app/utils/prism-scene/ray-label-atlas.ts`**.
- [ ] **Step 4: Rodar `npx vitest run tests/ray-label-atlas.test.ts`** e confirmar tudo verde.

---

### Task 3: Shaders da máscara O(1) de 40 cápsulas e leitura única no espectro em `shaders.ts`

**Files:**
- Modify: `app/utils/prism-scene/shaders.ts`
- Test: `tests/prism-scene-shader.test.ts`

**Interfaces:**
- Produces: `LABEL_MASK_VERTEX`, `LABEL_MASK_FRAGMENT`, atualização de `SPECTRUM_PARTICLE_VERTEX` trocando `uLabelRects`/`uLabelMetrics` por `uniform sampler2D uLabelMask` (leitura O(1)).

- [ ] **Step 1: Escrever testes falhando em `tests/prism-scene-shader.test.ts`** verificando:
  - `LABEL_MASK_VERTEX` e `LABEL_MASK_FRAGMENT` em GLSL 1, sem palavras reservadas, declarando atributos instanciados (`aCenter`, `aAxis`, `aMetrics`) e calculando cápsula + filamento (`clearAmount`, `bridgeAmount`);
  - `SPECTRUM_PARTICLE_VERTEX` usa `uLabelMask` (uma leitura O(1)) em vez de arrays de uniforms `uLabelRects`/`uLabelMetrics`.
- [ ] **Step 2: Rodar `npx vitest run tests/prism-scene-shader.test.ts`** e confirmar falha.
- [ ] **Step 3: Atualizar `app/utils/prism-scene/shaders.ts`**.
- [ ] **Step 4: Rodar `npx vitest run tests/prism-scene-shader.test.ts`** e confirmar tudo verde.

---

### Task 4: Render pass da máscara e 40 moedas instanciadas em `engine.ts`

**Files:**
- Modify: `app/utils/prism-scene/engine.ts`

- [ ] **Step 1: Adicionar `labelMaskScene`, `labelMaskTarget`, `labelMaskGeometry`, `labelMaskMaterial` (`CustomBlending`, `MaxEquation`), e passar `uLabelMask` para `spectrumParticles`**.
- [ ] **Step 2: Atualizar `updateRayLabelInstances()` para montar os 40 candidatos (6 `featured` + 34 `secondary`), gravar as cápsulas no buffer da máscara e os até 400 glifos no buffer de texto (com `quadSize` por `tier`, sem escurecer no hover)**.
- [ ] **Step 3: Renderizar `labelMaskScene` para `labelMaskTarget` em `render()` (limpando para transparente quando `opacity <= 0.001`), redimensionar em `resizePrismTarget()` e descartar em `discard()`**.
- [ ] **Step 4: Rodar `npm test` e `npm run typecheck`** e confirmar tudo verde.

---

### Task 5: Verificação visual no navegador Orca, refino, revisão e push na `main`

- [ ] **Step 1: Capturar `#espectro` no navegador Orca (`1440×900` 2×, `1280×800`, hover e mobile `390×844`)** e inspecionar legibilidade, densidade, hierarquia e ausência de escurecimento no hover. Refinar proporções se necessário.
- [ ] **Step 2: Despachar revisão de código somente leitura (`requesting-code-review`)** e aplicar eventuais ajustes.
- [ ] **Step 3: Rodar `npm test` e `npm run typecheck` (`verification-before-completion`)**, commitar somente nossos arquivos e fazer push na `main`.
