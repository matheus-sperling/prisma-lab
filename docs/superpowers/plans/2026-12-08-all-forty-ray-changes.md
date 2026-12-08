# Variação de 24 h nas 40 Moedas do Feixe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exibir a seta e a variação percentual de 24 h (`SIGLA ↑ X,XX%` / `SIGLA ↓ X,XX%`) em todas as 40 moedas da parada `#espectro` mantendo a hierarquia visual entre os 6 destaques (`13.5px`, brilho cheio) e as 34 secundárias (`10.5px`, mais sutis em repouso e acendendo no hover).

**Architecture:** Em `app/utils/prism-scene/ray-label-atlas.ts`, `composeRayLabelGlyphs` passa a emitir os glifos da variação de 24 h sempre que `changePercent` for finito em ambos os tiers (`featured` e `secondary`), `getRayLabelInk` diferencia o brilho de `up`/`down` entre destaque e secundária, e `MAX_LABEL_GLYPH_INSTANCES` sobe de `400` para `600`. Em `app/utils/prism-scene/engine.ts`, `updateRayLabelInstances` passa a enviar a variação de todas as 40 moedas com cotação e interpola continuamente tamanho, altura, padding, opacidade, destaque e cor com `featuredBlend` direto no centro da âncora 3D fixa, sem salto lateral nem mudança nos shaders.

**Tech Stack:** TypeScript, Three.js (`InstancedBufferGeometry`), Vitest, navegador embutido do Orca (`orca-cli`).

**Spec:** `docs/superpowers/specs/2026-12-08-all-forty-ray-changes-design.md`

## Global Constraints

- Nomes de código em inglês sem contrações (`AGENTS.md`); comentários e textos de tela em português do Brasil.
- Zero import de `three` ou DOM em `app/utils/prism-scene/model.ts` e nas funções puras de `app/utils/prism-scene/ray-label-atlas.ts`.
- Mesma arquitetura WebGL instanciada (uma draw call de máscara + uma draw call de glifos), sem alterar shaders se não houver necessidade.
- Passar o cursor em qualquer raio nunca escurece os textos das demais moedas.
- Validações obrigatórias antes do commit e push na `main`: `npm test`, `npm run typecheck`, inspeção visual no navegador embutido do Orca (`1440×900`, `1280×800`, hover e mobile `390×844`) e revisão de código.

## Review Focus

- **Orçamento de glifos nas 40 moedas reais de `PORTFOLIO`:** compor todas as 40 moedas com variação de dois dígitos (`-99.99`) deve ficar abaixo de `MAX_LABEL_GLYPH_INSTANCES` (`600`), sem descartar moedas no fim da lista (`MARSCOIN`, `DASH`).
- **Cotação ausente ou não finita (`null`, `NaN`, `Infinity`) nos dois tiers:** `composeRayLabelGlyphs` deve exibir apenas a sigla sem inventar `↑ 0,00%`.
- **Hierarquia cromática e de cápsula entre `featured` e `secondary`:** `secondary` emite os mesmos glifos de variação quando há cotação, mas com cápsula mais estreita (fonte `10.5px` e padding `5px`) e tintas `up`/`down` menos luminosas que `featured` sem perder a distinção verde/vermelho.
- **Transição contínua no lugar (`featuredBlend` 0 ↔ 1) sem salto lateral:** em `engine.ts`, entrar ou sair do Top 6 mantém o rótulo centrado na âncora 3D, sem deslocamento lateral artificial e sem apagar a variação quando `blend === 0`.
- **Densidade visual em `1440×900`, `1280×800` e mobile (`390×844`):** leitura clara das 40 variações sem sobreposição crítica (incluindo `MARSCOIN`), preservando a textura ASCII e mantendo as etiquetas ocultas em `<= 720px`.

---

### Task 1: Variação nos dois tiers, tinta secundária e buffer de 600 glifos em `ray-label-atlas.ts`

**Files:**
- Modify: `app/utils/prism-scene/ray-label-atlas.ts:28-29,110-172,232-268`
- Test: `tests/ray-label-atlas.test.ts`

**Interfaces:**
- Consumes: `Color`, `RayLabelTier` de `app/utils/prism-scene/model.ts`.
- Produces:
  - `MAX_LABEL_GLYPH_INSTANCES = 600`
  - `composeRayLabelGlyphs(asset: string, changePercent: number | null, advancePx: number, tier?: RayLabelTier)` — inclui glifos de variação em `featured` e `secondary` sempre que `typeof changePercent === 'number' && Number.isFinite(changePercent)`; caso contrário, retorna apenas os glifos da sigla.
  - `getRayLabelInk(tone: RayLabelGlyphTone, rayColor: Color, tier?: RayLabelTier): Color` — retorna `up`/`down` mais contidos para `secondary` (`[0.58, 0.86, 0.72]` e `[0.88, 0.56, 0.63]`) e vivos para `featured` (`[0.54, 0.99, 0.76]` e `[1.0, 0.56, 0.64]`).
  - `getRayLabelEmphasis(isHovered: boolean, tier?: RayLabelTier)` — mantém `featured` em `opacityScale: 1`, `secondary` em repouso em `opacityScale: 0.68` (suave e legível em `10.5px`) e `1` no hover.

- [ ] **Step 1: Atualizar e adicionar testes falhando em `tests/ray-label-atlas.test.ts`**

Cobrir no teste de composição, orçamento, casos não finitos e tintas:
```ts
// Secundária com cotação válida inclui sigla + variação com cápsula mais estreita que destaque.
const secondary = composeRayLabelGlyphs('DOGE', 7.19, 6.2, 'secondary')
expect(secondary.glyphs).toHaveLength(10)
expect(secondary.glyphs.slice(0, 4).every(item => item.tone === 'asset')).toBe(true)
expect(secondary.glyphs.slice(4).every(item => item.tone === 'up')).toBe(true)
expect(secondary.capsuleWidthPx).toBeCloseTo(secondary.totalWidthPx + RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX * 2, 5)
expect(secondary.capsuleWidthPx).toBeLessThan(result.capsuleWidthPx)

// Cotação ausente ou não finita cai só na sigla nos dois tiers.
for (const tier of ['featured', 'secondary'] as const) {
  for (const invalid of [null, Number.NaN, Number.POSITIVE_INFINITY]) {
    const onlyAsset = composeRayLabelGlyphs('DOGE', invalid, advancePx, tier)
    expect(onlyAsset.glyphs).toHaveLength(4)
    expect(onlyAsset.glyphs.every(item => item.tone === 'asset')).toBe(true)
  }
}

// Orçamento comporta todas as 40 moedas da carteira com variação de dois dígitos simultaneamente.
const totalPortfolioGlyphs = PORTFOLIO.reduce(
  (sum, coin) => sum + composeRayLabelGlyphs(coin.asset, -99.99, 6.2, 'secondary').glyphs.length,
  0,
)
expect(MAX_LABEL_GLYPH_INSTANCES).toBeGreaterThanOrEqual(600)
expect(totalPortfolioGlyphs).toBeLessThan(MAX_LABEL_GLYPH_INSTANCES)
```
E no teste de tintas (`getRayLabelInk`):
```ts
const secondaryUpInk = getRayLabelInk('up', [0.5, 0.5, 0.5], 'secondary')
const secondaryDownInk = getRayLabelInk('down', [0.5, 0.5, 0.5], 'secondary')
expect(secondaryUpInk[1]).toBeGreaterThan(secondaryUpInk[0])
expect(secondaryUpInk[1]).toBeLessThan(upInk[1])
expect(secondaryDownInk[0]).toBeGreaterThan(secondaryDownInk[1])
expect(secondaryDownInk[0]).toBeLessThan(downInk[0])
```

- [ ] **Step 2: Rodar `npx vitest run tests/ray-label-atlas.test.ts` e confirmar falha**

Run: `npx vitest run tests/ray-label-atlas.test.ts`
Expected: FAIL na contagem de glifos da moeda secundária (`expected 4 to be 10`), no teto `MAX_LABEL_GLYPH_INSTANCES` (`400 < 600`) e nas tintas `up`/`down` de `secondary`.

- [ ] **Step 3: Implementar as mudanças em `app/utils/prism-scene/ray-label-atlas.ts`**

- Elevar `MAX_LABEL_GLYPH_INSTANCES` para `600`.
- Em `composeRayLabelGlyphs`, trocar a condição para `const shouldShowChange = typeof changePercent === 'number' && Number.isFinite(changePercent)` e atualizar o comentário JSDoc.
- Em `getRayLabelInk`, diferenciar `tone === 'up'` (`secondary`: `[0.58, 0.86, 0.72]`, `featured`: `[0.54, 0.99, 0.76]`) e `tone === 'down'` (`secondary`: `[0.88, 0.56, 0.63]`, `featured`: `[1.0, 0.56, 0.64]`).
- Em `getRayLabelEmphasis`, ajustar `secondary` em repouso para `opacityScale: 0.68` (mantendo `isHovered ? 1 : 0.68`).

- [ ] **Step 4: Rodar `npx vitest run tests/ray-label-atlas.test.ts` e confirmar verde**

Run: `npx vitest run tests/ray-label-atlas.test.ts`
Expected: PASS em todos os casos do arquivo.

---

### Task 2: Propagar variação nas 40 moedas com transição contínua em `engine.ts`

**Files:**
- Modify: `app/utils/prism-scene/engine.ts:1-9,30-36,1314-1400`

**Interfaces:**
- Consumes: `MAX_LABEL_GLYPH_INSTANCES`, `RAY_LABEL_HORIZONTAL_PADDING_PX`, `RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX`, `composeRayLabelGlyphs`, `getRayLabelEmphasis`, `getRayLabelInk` de `app/utils/prism-scene/ray-label-atlas.ts`.
- Produces: atualização interna de `PrismScene.updateRayLabelInstances()` para renderizar `SIGLA ↑ X,XX%` em todas as 40 moedas com cotação válida, interpolando suavemente com `featuredBlend`.

- [ ] **Step 1: Atualizar `updateRayLabelInstances()` e imports/comentários em `app/utils/prism-scene/engine.ts`**

- Importar `RAY_LABEL_HORIZONTAL_PADDING_PX` de `./ray-label-atlas`.
- Em `updateRayLabelInstances()`:
  - Trocar `const shouldShowChange = blend > 0.02 && typeof change === 'number' && Number.isFinite(change)` por `const shouldShowChange = typeof change === 'number' && Number.isFinite(change)`.
  - Usar `const tierForText: RayLabelTier = blend >= 0.5 ? 'featured' : 'secondary'` e `const horizontalPadding = MathUtils.lerp(RAY_LABEL_SECONDARY_HORIZONTAL_PADDING_PX, RAY_LABEL_HORIZONTAL_PADDING_PX, blend)`.
  - Remover `assetCenterShift` e o fade condicionado `changeFade` (todas as moedas com cotação já exibem a variação; a cápsula ativa passa a ser `composed.totalWidthPx + horizontalPadding * 2`, mantendo o texto centrado na âncora 3D sem salto lateral).
  - Interpolar a tinta de todos os tons (`asset`, `up`, `down`) entre `getRayLabelInk(glyph.tone, ray.color, 'secondary')` e `getRayLabelInk(glyph.tone, ray.color, 'featured')` usando `blend`.
- Atualizar o comentário de cabeçalho em `engine.ts` descrevendo que todas as 40 moedas exibem sigla e variação com hierarquia entre os 6 destaques e as 34 secundárias.

- [ ] **Step 2: Rodar suíte completa de testes e typecheck**

Run: `npm test` e `npm run typecheck`
Expected: todos os testes passando e `typecheck` encerrando com código `0`.

---

### Task 3: Verificação visual no navegador Orca, revisão de código e push na `main`

**Files:**
- Possible fine-tuning: `app/utils/prism-scene/ray-label-atlas.ts` (se a inspeção visual pedir ajuste fino em `opacityScale`, `tint` ou padding das secundárias)

- [ ] **Step 1: Subir o servidor local de desenvolvimento e capturar `#espectro` no navegador embutido do Orca (`orca-cli`)**

Inspecionar capturas reais em:
- `1440×900` (repouso na parada `#espectro`: confirmar as 40 moedas com `↑`/`↓` + `%`, hierarquia nítida entre Top 6 e 34 secundárias, textura ASCII preservada, `MARSCOIN` e `DASH` presentes no fim da lista sem truncamento);
- `1440×900` com hover em uma moeda secundária (confirmar que ela acende para brilho cheio sem escurecer as demais);
- `1280×800` (confirmar ausência de sobreposição ilegível entre rótulos vizinhos);
- `390×844` mobile (confirmar etiquetas ocultas sem deixar máscara escura no feixe).

Se a inspeção visual apontar necessidade de refino (ex.: opacidade ou tinta das 34 secundárias), ajustar, rodar testes e recapturar.

- [ ] **Step 2: Despachar revisão de código somente leitura (`requesting-code-review`)**

Revisar o diff completo contra o spec, as regras de `AGENTS.md` (naming em inglês sem contrações, comentários em português) e os itens de `Review Focus`. Aplicar eventuais ajustes.

- [ ] **Step 3: Verificação final (`verification-before-completion`), commit e push na `main`**

Run: `npm test` e `npm run typecheck`
Expected: ambos verdes após a última edição.
Em seguida, commitar spec, plano e alterações de código/testes em `main` e fazer `git push origin main` (mencionando que o push inicia a publicação automática).
