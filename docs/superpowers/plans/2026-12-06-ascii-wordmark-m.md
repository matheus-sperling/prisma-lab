# Novo desenho do M no letreiro ASCII Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a terceira perna central do `M` no letreiro `PRISMA / LAB` por um `M` maiúsculo clássico e simétrico (duas hastes verticais retas + `V` diagonal contínuo até a base), removendo o código antigo de `rebuildLegsOfM` e `snapLegToColumns`.

**Architecture:** Extrair uma função pura `composeClassicMShape` em `app/utils/ascii-wordmark-renderer.ts` que calcula os dois retângulos das hastes verticais e o polígono simétrico do `V` central (diagonais paralelas de espessura uniforme descendo até a base) a partir da caixa medida do `M` da Geist Mono. No `composeWordmarkField`, `redrawClassicM` limpa a caixa do `M` na `highResolutionCanvas` e desenha essas formas antes de gerar `inkIntegral`, máscara reduzida e chanfro (`bevelX`/`bevelY`), eliminando `LegBox`, `middleLegOfM`, `M_LEG_GAP_RATIO` e `snapLegToColumns`.

**Tech Stack:** TypeScript, Canvas 2D API, Vitest (`npm test`), Nuxt Typecheck (`npm run typecheck`).

**Spec:** `docs/superpowers/specs/2026-12-06-ascii-wordmark-m-design.md`

## Global Constraints

- Nomes em inglês sem contrações (`AGENTS.md`); comentários, textos de teste e mensagens de commit em português do Brasil.
- Não alterar as outras letras (`P, R, I, S, A, L, B`), o algoritmo de grade/ondas/cromo/sopro do cursor, nem o fallback estático `app/utils/ascii-wordmark.ts`.
- Manter exatamente a mesma caixa horizontal (`outerLeft..outerRight`) e altura (`capTop..baseline`) medidas no `M` da Geist Mono 800.
- `npm test` e `npm run typecheck` precisam passar antes de qualquer commit/push na `main` (`AGENTS.md`).

## Review Focus

- `fontStemWidth` muito largo (ex.: fonte reserva pesada): `stemWidth` deve ficar limitado a `letterWidth * 0.215` para os vãos triangulares não fecharem.
- Caixas com proporções mais estreitas ou largas: `diagJoinY` nunca deve subir acima de `capTop + stemWidth * 0.5` nem passar de `baseline`.
- Simetria exata em torno de `(outerLeft + outerRight) / 2`: vértices espelhados do `V` e hastes esquerda/direita com larguras e distâncias idênticas ao centro.
- Paralelismo das diagonais do `V`: borda interna e borda externa de cada braço do `V` com a mesma inclinação (`dx / dy`) para espessura uniforme e encosto limpo na `baseline`, sem haste vertical pendurada.
- Remoção limpa do caminho antigo: zero referências restantes a `rebuildLegsOfM`, `snapLegToColumns`, `LegBox`, `middleLegOfM` ou `M_LEG_GAP_RATIO` no renderer e nos testes.

---

### Task 1: Geometria pura do M clássico (`composeClassicMShape`)

**Files:**
- Modify: `app/utils/ascii-wordmark-renderer.ts`
- Test: `tests/ascii-wordmark.test.ts`

**Interfaces:**
- Consumes: nada externo (função geométrica pura).
- Produces:
  - `export interface Rect { x: number; y: number; width: number; height: number }`
  - `export interface Point { x: number; y: number }`
  - `export interface ClassicMShape { leftStem: Rect; rightStem: Rect; centerV: Point[] }`
  - `export const composeClassicMShape = (outerLeft: number, outerRight: number, capTop: number, baseline: number, fontStemWidth: number): ClassicMShape`

- [ ] **Step 1: Escrever os testes que falham para `composeClassicMShape`**

Adicionar em `tests/ascii-wordmark.test.ts` um bloco `describe('composeClassicMShape', ...)` importando `composeClassicMShape` de `../app/utils/ascii-wordmark-renderer` com os casos:
1. **Hastes verticais iguais e simétricas na caixa da fonte** (`outerLeft = 100, outerRight = 320, capTop = 40, baseline = 320, fontStemWidth = 54`):
   - `leftStem.x === 100`, `leftStem.y === 40`, `leftStem.height === 280`
   - `rightStem.x + rightStem.width === 320`, `rightStem.y === 40`, `rightStem.height === 280`
   - `leftStem.width === rightStem.width` e `leftStem.width <= (320 - 100) * 0.215 + 1e-6`
2. **Polígono do V perfeitamente simétrico, encostando na base sem haste vertical abaixo** (`centerX = 210`):
   - Todos os 9 vértices de `centerV` estão dentro de `[outerLeft, outerRight]` e `[capTop, baseline]`
   - Ponto do vale interno (`centerV[1]`) tem `x === 210` e `y === 40 + 280 * 0.65`
   - Base do vértice (`centerV[5]` e `centerV[6]`) tem `y === 320` (encosta exatamente na `baseline`), centrada em `210` (`centerV[5].x + centerV[6].x === 420`) e largura positiva `< leftStem.width`
   - Espelhamento horizontal: para os pares `(0, 2)`, `(3, 8)`, `(4, 7)`, `(5, 6)`, `(pA.x + pB.x) / 2` é `210` e `pA.y === pB.y`
3. **Diagonais paralelas e vãos triangulares abertos**:
   - Inclinação interna `(centerV[1].x - centerV[0].x) / (centerV[1].y - centerV[0].y)` é igual (até `1e-5`) à inclinação externa `(centerV[6].x - centerV[7].x) / (centerV[6].y - centerV[7].y)`
   - Na metade inferior (`y = baseline`), há vão aberto entre `leftStem.x + leftStem.width` e `centerV[6].x` (`centerV[6].x - (leftStem.x + leftStem.width) > leftStem.width * 0.6`)
4. **Limites com `fontStemWidth` exagerado e caixa estreita**:
   - Com `fontStemWidth = 120` numa caixa `220 × 280`, `leftStem.width` é limitado a `220 * 0.215` e `centerV[7].y >= capTop + leftStem.width * 0.5` e `centerV[7].y < baseline`.

- [ ] **Step 2: Rodar os testes para confirmar falha**

Run: `npx vitest run tests/ascii-wordmark.test.ts`
Expected: FAIL indicando que `composeClassicMShape` não existe em `app/utils/ascii-wordmark-renderer.ts`.

- [ ] **Step 3: Implementar `Rect`, `Point`, `ClassicMShape` e `composeClassicMShape` em `app/utils/ascii-wordmark-renderer.ts`**

Definir as interfaces exportadas `Rect`, `Point` e `ClassicMShape` e implementar:
`export const composeClassicMShape = (outerLeft: number, outerRight: number, capTop: number, baseline: number, fontStemWidth: number): ClassicMShape`

Usando as proporções aprovadas da opção B:
- `letterWidth = outerRight - outerLeft`, `capHeight = baseline - capTop`, `middleCenter = (outerLeft + outerRight) / 2`
- `stemWidth = Math.min(fontStemWidth * 0.9, letterWidth * 0.215)`
- `apexHalfWidth = stemWidth * 0.42`, `topShoulderWidth = stemWidth * 1.1`
- `innerApexY = capTop + capHeight * 0.65`
- `diagonalSlopeX = (middleCenter - (outerLeft + topShoulderWidth)) / (innerApexY - capTop)`
- `diagonalJoinY = clamp(baseline - (middleCenter - apexHalfWidth - (outerLeft + stemWidth)) / diagonalSlopeX, capTop + stemWidth * 0.5, baseline)`
- `centerV` com os 9 vértices na ordem exata do polígono fechado:
  `[topInnerLeft, innerApex, topInnerRight, topOuterRight, rightJoin, bottomRightApex, bottomLeftApex, leftJoin, topOuterLeft]`
  onde `topOuterLeft.x = outerLeft + stemWidth * 0.25` e `topOuterRight.x = outerRight - stemWidth * 0.25`.

- [ ] **Step 4: Rodar os testes para confirmar sucesso**

Run: `npx vitest run tests/ascii-wordmark.test.ts`
Expected: PASS (todos os testes de `tests/ascii-wordmark.test.ts`, incluindo os novos de `composeClassicMShape`).

---

### Task 2: Integrar `redrawClassicM`, remover terceira perna antiga e validar tudo

**Files:**
- Modify: `app/utils/ascii-wordmark-renderer.ts`
- Modify: `tests/ascii-wordmark.test.ts`

**Interfaces:**
- Consumes: `composeClassicMShape` da Task 1.
- Produces: `composeWordmarkField` redesenhando o `M` via `redrawClassicM` sem `middleLegOfM`, `LegBox` ou `snapLegToColumns`.

- [ ] **Step 1: Atualizar os testes removendo a suíte obsoleta de `snapLegToColumns`**

Em `tests/ascii-wordmark.test.ts`:
- Remover `snapLegToColumns` do `import`.
- Remover o bloco `describe('snapLegToColumns', ...)`.

- [ ] **Step 2: Substituir `rebuildLegsOfM` e remover o caminho da terceira perna em `app/utils/ascii-wordmark-renderer.ts`**

Em `app/utils/ascii-wordmark-renderer.ts`:
- Remover `M_LEG_GAP_RATIO`, `LegBox`, `middleLegOfM` de `WordmarkField`, `rebuildLegsOfM` e `snapLegToColumns`.
- Implementar `redrawClassicM(context: CanvasRenderingContext2D, centerX: number, capTop: number, baseline: number): void`:
  - Mede `outerLeft`, `outerRight` e `fontStemWidth` na linha perto da base (`baseline - capHeight * 0.03`), exatamente como antes; se não encontrar o vão entre as pernas de fora, retorna sem modificar o canvas.
  - Limpa a área do `M` (`context.clearRect(outerLeft - 6, capTop - 6, letterWidth + 12, capHeight + 12)`).
  - Chama `composeClassicMShape(outerLeft, outerRight, capTop, baseline, fontStemWidth)` e preenche `leftStem`, `rightStem` e o caminho fechado `centerV` com `#fff`.
- Em `composeWordmarkField`, trocar a chamada `rebuildLegsOfM(...)` por `redrawClassicM(...)` (antes do `drawImage` para `scaledCanvas`, `inkIntegral` e `blurMask`) e remover o campo `middleLegOfM` do objeto retornado.
- Em `buildGrid`, trocar `legSnappedCoverage` por `cellCoverage` direto para `squareRectangleCorners(cellCoverage, columns, rows)`.

- [ ] **Step 3: Rodar toda a suíte de testes e o typecheck**

Run: `npm test`
Expected: PASS em todos os arquivos de teste.

Run: `npm run typecheck`
Expected: saída com código 0, sem erros de TypeScript.

- [ ] **Step 4: Conferir que não sobrou nenhuma referência morta ao caminho antigo**

Verificar com busca no repo que `rebuildLegsOfM`, `snapLegToColumns`, `middleLegOfM`, `LegBox` e `M_LEG_GAP_RATIO` não aparecem em nenhum arquivo de código ou teste.

- [ ] **Step 5: Commit e push na `main` (conforme `AGENTS.md`)**

Após todas as validações e revisão de código passarem, commitar `docs/superpowers/specs/2026-12-06-ascii-wordmark-m-design.md`, `docs/superpowers/plans/2026-12-06-ascii-wordmark-m.md`, `app/utils/ascii-wordmark-renderer.ts` e `tests/ascii-wordmark.test.ts` e fazer push para `main`.
