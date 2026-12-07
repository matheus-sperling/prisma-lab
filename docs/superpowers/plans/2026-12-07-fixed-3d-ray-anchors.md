# Fixed 3D Ray Anchors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o reposicionamento 2D por quadro por âncoras 3D fixas calculadas uma única vez para cada uma das 40 moedas, somando histerese de `0,25` p.p. e transição suave no mesmo lugar para os 6 destaques.

**Architecture:** `app/utils/prism-scene/model.ts` expõe `composeFixedRayAnchors(rays)` (que projeta os 40 raios uma só vez na pose canônica da parada `#espectro` e resolve 40 `worldDistance` permanentes com espaçamento coprimo `(index * 5) % 8` e folga SAT suficiente para qualquer destaque sem sobrepor vizinhas) e `getRayMarket(changes, labelCount, previousLabeled, hysteresisPercent)`. Em `app/utils/prism-scene/engine.ts`, cada moeda projeta direto o seu ponto 3D `fan.position + ray.direction * rayAnchorDistances[index]` e tangente 3D, sem re-empacotar nem pular de coluna na rolagem, no mouse ou nas cotações; um vetor `featuredBlend` amortecido faz a transição suave no lugar quando o Top 6 muda.

**Tech Stack:** TypeScript, Three.js, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-fixed-3d-ray-anchors-design.md`

## Global Constraints

- Nomes de código em inglês sem contrações (`AGENTS.md`); comentários e textos de tela em português.
- Zero import de `three` ou DOM em `app/utils/prism-scene/model.ts`.
- Nenhuma moeda pode mudar de coluna ou pular de posição durante rolagem, giro do cursor, balanço do prisma ou atualização de cotações.
- Passar o cursor em qualquer raio continua sem escurecer as demais moedas.
- Validações obrigatórias antes do push na `main`: `npm test`, `npm run typecheck`, inspeção visual no navegador embutido do Orca e revisão de código.

## Review Focus

- **Cobertura das 40 moedas sem colisão na câmera canônica (`stop 3`):** `composeFixedRayAnchors` devolve exatamente `rays.length` distâncias positivas finitas; todas caem dentro da área direita do espectro sem colisão SAT nem mesmo quando 6 moedas ganham largura de destaque.
- **Estabilidade da projeção tangente 3D:** projetar `anchorWorld` e `anchorWorld + direction * 0.5` garante ângulo exato na perspectiva da câmera, virado para ler sempre da esquerda para a direita (`axisX >= 0`), descartando com segurança se o ponto ficar atrás do plano `MIN_BEAM_DEPTH`.
- **Histerese sem travar moeda que inverte sinal ou fica `null`:** só moedas ainda com o mesmo sinal (alta > 0 ou queda < 0) mantêm o bônus de `0,25` p.p.
- **Modo `prefers-reduced-motion: reduce`:** `featuredBlend` atualiza de imediato (sem animação contínua) e as âncoras permanecem fixas.
- **Remoção limpa de código morto:** `composeRayLabelLayout`, `RayLabelCandidate` e `RayLabelPlacement` saem de `model.ts` após substituição completa.

---

### Task 1: Âncoras 3D fixas e histerese no Top 6 em `model.ts`

**Files:**
- Modify: `app/utils/prism-scene/model.ts`
- Test: `tests/prism-scene-model.test.ts`

**Interfaces:**
- Produces:
  - `RAY_FEATURED_HYSTERESIS_PERCENT = 0.25`
  - `getRayMarket(changes, labelCount = 3, previousLabeled = [], hysteresisPercent = RAY_FEATURED_HYSTERESIS_PERCENT): RayMarket`
  - `composeFixedRayAnchors(rays: readonly Ray[], options?: FixedRayAnchorOptions): number[]`

- [ ] **Step 1: Escrever testes falhando em `tests/prism-scene-model.test.ts`** cobrindo:
  - `getRayMarket` com histerese (incumbente segura o lugar numa troca de `0,10` p.p., cede acima de `0,25` p.p., perde imediatamente ao inverter sinal ou ficar `null`);
  - `composeFixedRayAnchors(getRayLayout(40, RAY_SPREAD, RAY_BASE_ANGLE))` devolve 40 distâncias 3D finitas e positivas, determinísticas, que projetadas na câmera de `stop 3` em `1440×900` cabem na metade direita sem nenhuma colisão SAT (mesmo promovendo 6 moedas para largura de destaque no próprio lugar).
- [ ] **Step 2: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar falha.
- [ ] **Step 3: Implementar histerese em `getRayMarket` e `composeFixedRayAnchors` em `app/utils/prism-scene/model.ts`**, removendo o antigo `composeRayLabelLayout`.
- [ ] **Step 4: Rodar `npx vitest run tests/prism-scene-model.test.ts`** e confirmar tudo verde.

---

### Task 2: Projeção 3D direta e transição suave no lugar em `engine.ts`

**Files:**
- Modify: `app/utils/prism-scene/engine.ts`
- Modify: `app/utils/prism-scene/ray-label-atlas.ts` (suporte a mistura suave `featuredBlend` na ênfase/cor/tamanho quando necessário, com testes em `tests/ray-label-atlas.test.ts`)

- [ ] **Step 1: Escrever teste em `tests/ray-label-atlas.test.ts`** verificando interpolação suave de `getRayLabelVisualStyle` (ou manter `getRayLabelEmphasis`/`getRayLabelInk` limpos e interpolar `featuredBlend` de forma pura e testada).
- [ ] **Step 2: Atualizar `engine.ts`**:
  - calcular `private readonly rayAnchorDistances = composeFixedRayAnchors(this.rays)` uma única vez;
  - passar `this.rayMarket.labeled` para `getRayMarket` em `setRayChanges`;
  - manter `private featuredBlend = new Float32Array(this.rays.length)` suavizado por `deltaSeconds` (imediato em `isReduced`);
  - em `updateRayLabelInstances()`, projetar cada uma das 40 âncoras 3D diretamente para o buffer WebGL (`fan.position + ray.direction * distance`) com sua tangente 3D — zero re-layout 2D por quadro, recorte suave apenas bem fora da tela;
  - manter `projectRays` enxuto apenas para detecção de hover do cursor (4 floats por raio em vez de 8!).
- [ ] **Step 3: Rodar `npm test` e `npm run typecheck`** e confirmar tudo verde.

---

### Task 3: Verificação visual de estabilidade no navegador Orca, revisão e push na `main`

- [ ] **Step 1: Capturar `#espectro` em repouso, com movimento do mouse em vários pontos e durante rolagem leve no navegador Orca** — confirmar visualmente que nenhuma moeda pula de coluna nem se re-empacota!
- [ ] **Step 2: Despachar revisão de código somente leitura (`requesting-code-review`)** e aplicar eventuais ajustes.
- [ ] **Step 3: Rodar `npm test` e `npm run typecheck` (`verification-before-completion`)**, commitar somente nossos arquivos, fazer push na `main` e confirmar o deploy verde na Vercel.
