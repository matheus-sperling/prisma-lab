# Ilustrações em ASCII nativo no Prisma (`#prisma`) e no Feixe (`#teste`) da landing

## Intenção e motivo
Substituir completamente os overlays HTML/SVG das paradas `#prisma` ("As regras decidem") e `#teste` ("Testado antes, acompanhado depois") da landing pública por **ilustrações esculpidas diretamente na grade ASCII do WebGL** — dentro do próprio prisma em `#prisma` e dentro do próprio leque colorido em `#teste`. Assim como as 40 etiquetas das moedas em `#espectro` foram integradas à luz do leque em WebGL, as duas paradas passam a usar a mesma grade de células (`uCell`), os mesmos glifos geométricos (`· - / \ | + *`), o mesmo atlas óptico de 2 canais (`ray-label-atlas.ts`) com canal de recorte O(1) (`uLabelMask`) e a mesma física do sopro do cursor (`uState`), eliminando qualquer aspecto de caixa colada por cima da cena.

## Objetivos, não-objetivos e anti-objetivos
- **Objetivos:**
  - Remover totalmente os overlays HTML/SVG (`LandingRuleOverlay.vue`, `LandingTestTimeline.vue` e `.landing-stage-art`) das paradas `#prisma` e `#teste`.
  - **Parada `#prisma` (Circuito de regras gravado no prisma):** dentro da silhueta viva do prisma (`uPrism.a > 0.02`, mantendo a borda metálica em cromo brilhante), acalmar suavemente os glifos internos do metal e esculpir na mesma grade ASCII: faixa de Bollinger(20, 2) em nuvem tênue de pontos lilases (`·`), `EMA(50)` em traços ciano (`- / \`), preço em traços brancos orientados pelo declive real da curva, separador discreto, oscilador `RSI(14)` com limiar tracejado `30` e trecho sobrevendido aceso em `--accent`, coluna vertical pontilhada (`:`) alinhada na barra exata em que `RSI(14) < 30` e `preço > EMA(50)` (calculados por `#shared/engine/indicators`), nó de disparo pulsante `*`/`+`, e pulso ASCII viajando até a face direita do prisma para disparar `flashRays()` no leque. Micro-rótulos retos (`EMA(50)`, `RSI(14)`, `30`, `COMPRA`) no atlas óptico WebGL com recorte `uLabelMask`.
  - **Parada `#teste` (Fenda temporal no feixe):** diretamente dentro da grade ASCII do leque (`SPECTRUM_PARTICLE_VERTEX`), dividir uma faixa horizontal reta com uma fenda vertical luminosa `|` / `:` marcando `AGORA`: à esquerda (**Backtest**), o arco-íris do feixe dessatura suavemente para prata/grafite técnico enquanto 22 candles em colunas ASCII (`|` pavios, `+`/`-` corpos) e marcadores `*` verdes/vermelhos desenham o histórico; à direita (**Conta Demo**), o feixe volta à cor vibrante com 6 candles ASCII vivos (o último respirando devagar em `--accent` quando ativo) e anéis ASCII concêntricos se expandindo ao redor das ordens executadas. Micro-rótulos retos (`BACKTEST`, `AGORA`, `DEMO`) no atlas óptico WebGL com recorte `uLabelMask`.
  - Física compartilhada do cursor (`uState`): passar o mouse sobre qualquer parte dos desenhos ou rótulos espalha os glifos e letras como areia luminosa e os traz de volta na mola.
  - Sincronia com a coreografia GSAP da coluna esquerda: cada condição em `#prisma` e cada passo em `#teste` revela seu canal correspondente no shader via método imperativo (zero reatividade do Vue por quadro).
  - Acessibilidade e responsividade: `prefers-reduced-motion: reduce` exibe ambas as gravações completas de imediato sem pulso/respiração/ondas contínuas; telas `<= 720px` (`uIsNarrow`) mantêm as gravações desligadas (igual às etiquetas de `#espectro`), e `PrismFallback.vue` permanece limpo sem overlays.
- **Não-objetivos:**
  - Mostrar números reais de resultado de backtest ou experimento na landing (as séries continuam sintéticas, determinísticas e estritamente ilustrativas).
  - Tornar os gráficos de `#prisma` ou `#teste` clicáveis ou com tooltip de hover (o cartão de vidro `.landing-ray-card` continua exclusivo de `#espectro`).
  - Alterar a abertura (`#abertura`), o feixe de entrada (`#luz`), as 40 moedas (`#espectro`), a autoria (`#autoria`) ou a tela de login (`#porta`).
- **Anti-objetivos:**
  - Manter qualquer elemento HTML/SVG flutuando sobre o canvas em `#prisma` ou `#teste`.
  - Distorcer textos ou curvas com projeção afim/rotação ou fazê-los balançar com a inclinação do prisma ao mover o mouse (apenas o sopro `uState` interage com o cursor; o quadro lógico das gravações permanece reto em `0°` ancorado em `STOP_ANCHORS`).
  - Criar render targets ou draw calls extras para os textos das paradas (reaproveitar os mesmos `labelMesh` e `labelMaskMesh`, ociosos fora de `#espectro`).
  - Permitir que glifos ASCII se empilhem por cima dos rótulos ópticos (todo rótulo deve recortar o fundo em O(1) via `uLabelMask` tanto no prisma quanto no leque).
  - Executar laços por candle ou por segmento dentro dos shaders de partículas (amostragem estritamente O(1) por célula via `DataTexture`).

## Restrições
- Apenas `app/utils/prism-scene/engine.ts` pode importar `three`. Toda a geração das séries sintéticas, codificação das `DataTexture`, posicionamento dos retângulos de palco e layout dos rótulos vive em módulos puros TypeScript (`app/utils/prism-scene/stage-ascii.ts` e `app/utils/prism-scene/ray-label-atlas.ts`) sem `three` nem DOM, testáveis diretamente no Vitest.
- Shaders compatíveis com GLSL ES 1.00 do `THREE.ShaderMaterial` (sem `fwidth`, `in`/`out` ou indexação dinâmica de arrays).
- Todos os recursos GPU criados (`DataTexture`, materiais, geometrias) devem ser registrados em `this.track(...)` e descartados em `discard()`.
- Em `ASCII_PARTICLE_VERTEX` e `SPECTRUM_PARTICLE_VERTEX`, cada célula realiza no máximo consultas O(1) de textura.
- Seguir integralmente `AGENTS.md` (código/identificadores/uniforms/arquivos em inglês; comentários, textos de tela e commits em pt-BR; `npm test` e `npm run typecheck` verdes antes de commit e push na `main`).

## Abordagens consideradas
- **1 · Esculpido no Prisma e no Feixe em ASCII nativo (escolhida pelo usuário):** os próprios glifos `· - / \ | + *` do prisma e do leque formam o gráfico da regra e a linha do tempo `Backtest → AGORA → Demo`, com micro-rótulos no atlas óptico WebGL existente e sopro do cursor compartilhado. *Motivo:* une leitura técnica clara com integração visual 100% nativa à obra WebGL, no mesmo nível de coesão das 40 moedas de `#espectro`.
- **2 · Ondas Ópticas em Fase (abstrato):** duas ondas interferindo no prisma e fluxo abstrato através da fenda `AGORA` no feixe. *Troca:* mais poético e minimalista, mas menos didático ao ilustrar EMA(50), RSI(14) < 30 e candles.
- **3 · Terminal Braille & Blocos Unicode no WebGL:** curvas em braille (`⣀⣤⣶⣿`) e velas em blocos (`│┃█`). *Troca:* curvas de maior resolução por célula, mas introduz um segundo vocabulário visual diferente dos glifos geométricos do restante da landing.

## Decisões de design e arquitetura técnica

### 1. Módulo puro `app/utils/prism-scene/stage-ascii.ts`
- **Dados da regra (`#prisma`):**
  - Série determinística calibrada (`composeExampleCloses`) alimentando `ema(50)`, `rsi(14)` e `sma(20)` (Bollinger 20, 2) de `#shared/engine/indicators`, garantindo disparo real de `RSI(14) < 30 && price > EMA(50)` e banda de Bollinger orgânica (`bandWidthRatio < 2.6`) na janela visível de 30 barras.
  - Amostragem reamostrada suavemente (interpolação Catmull-Rom) para `RULE_DATA_SAMPLES = 64` colunas em uma `DataTexture` `64 × 2` RGBA8 (`LinearFilter` em S, `NearestFilter` em T / ou interpolação explícita de duas linhas) — decisão: usar `NearestFilter` com interpolação linear horizontal feita em 2 texels no shader para evitar vazamento vertical entre a linha 0 (preço) e a linha 1 (RSI/declives):
    - **Linha 0 (`y = 0`):** `R = priceNorm`, `G = emaNorm`, `B = upperBandNorm`, `A = lowerBandNorm` (mapeados para `0.06..0.94` da subfaixa de preço).
    - **Linha 1 (`y = 1`):** `R = rsiNorm` (`0..100` → `0..1`), `G = priceSlopeEncoded` (`0.5 + clamp(slope, -1, 1) * 0.5`), `B = emaSlopeEncoded`, `A = isRsiLow` (`1` se `rsi < 30`, `0` caso contrário).
  - Metadados puros retornados: `signalU`, `signalPriceNorm`, `signalEmaNorm`, `signalRsiNorm`, `rsiThresholdNorm = 0.30` e posições normalizadas `(u, v)` dos rótulos `EMA(50)`, `RSI(14)`, `30` e `COMPRA`.
- **Dados da linha do tempo (`#teste`):**
  - `TIMELINE_SLOTS = 30` colunas em uma `DataTexture` `30 × 2` RGBA8 (`NearestFilter`): slots `0..21` = 22 candles históricos (Backtest), slots `22..23` = vão limpo em volta da fenda `AGORA` (`nowU = 23 / 30`), slots `24..29` = 6 candles da conta Demo (slot 29 é o candle em formação).
    - **Linha 0 (`y = 0`):** `R = bodyBottomNorm`, `G = bodyTopNorm`, `B = wickBottomNorm`, `A = wickTopNorm` (tudo `0` nos slots de vão).
    - **Linha 1 (`y = 1`):** `R = hasCandle` (`255` ou `0`), `G = isUp` (`255` alta, `0` baixa), `B = isDemo` (`255` Demo, `0` histórico), `A = markCode` (`0` sem marca, `128` compra, `255` venda — posicionada abaixo de `wickBottom` na compra e acima de `wickTop` na venda).
  - Metadados puros retornados: `nowU`, posições normalizadas `(u, v, isBuy)` das 2 ordens da Demo (para o shader desenhar as ondas concêntricas ASCII em O(1)) e posições dos rótulos `BACKTEST`, `AGORA` e `DEMO`.
- **Retângulos estáveis no espaço do buffer WebGL (`composePrismAsciiRect` e `composeBeamAsciiRect`):**
  - **Em `#prisma` (`composePrismAsciiRect` — decisão técnica após revisão):** em vez de um percentual fixo do viewport (que vazaria da silhueta triangular em `1280×720` e `1024×768`), o retângulo reto (`0°`) é **inscrito geometricamente no triângulo projetado do prisma em repouso** (`PRISM_FACE_CORNERS` em `z = 0`, projetados pela câmera atual), deixando margem explícita de borda metálica em cromo ao redor das três arestas (`rimInset`). Dentro do triângulo equilátero projetado, a base mais larga comporta naturalmente o painel de Preço + Bollinger + EMA acima e o RSI(14) abaixo sem jamais vazar para fora do vidro em `1440×900`, `1280×720` ou `1024×768`.
  - **Estabilização do giro na parada `#prisma` (decisão técnica após revisão):** enquanto `prismaStrength > 0`, o giro do prisma com o mouse (`POINTER_TILT`) é amortecido proporcionalmente (`1 - prismaStrength`, mantendo o balanço sutil e a superfície líquida e 100% do sopro de partículas `uState`). Assim a silhueta do triângulo não fatia os cantos do gráfico nem os rótulos ao mover o cursor, enquanto os glifos continuam reagindo ao vento do mouse.
  - **Em `#teste` (`composeBeamAsciiRect`):** faixa horizontal ampla e reta (`0°`) em pixels do buffer (`y` para cima), centrada na âncora 3D fixa `STOP_ANCHORS[4]` (`pointOnCenterRay(10)`), com largura `min(620px, viewportWidth * 0.44)` e altura `min(245px, viewportHeight * 0.30)`, limitada com folga segura contra a coluna de texto à esquerda (`~45%` da largura em telas largas, cedendo suavemente em telas intermediárias para nunca cortar à direita), barra superior (`76px`), trilho direito (`68px`) e rodapé (`28px`).

### 2. Integração nos shaders (`app/utils/prism-scene/shaders.ts`)
- **`ASCII_PARTICLE_VERTEX` e `ASCII_PARTICLE_FRAGMENT` (`#prisma`):**
  - Recebe `uLabelMask`, `uRuleData`, `uRuleRect`, `uRuleReveal` (`chart, rsi, ema, signal`), `uRulePulse` (`signalU, signalPriceNorm, pulseProgress, stageStrength`) e `uRuleMetrics` (`signalEmaNorm, signalRsiNorm, rsiThresholdNorm, time`).
  - Passa `varying vec3 vInk` para o fragment shader (quando `stageStrength == 0`, reproduz exatamente o cromo metálico atual sem alteração visual fora de `#prisma`).
  - Dentro do triângulo (`metal.a >= 0.02`) e dentro de `uRuleRect` com suavização interna nas bordas (preservando a silhueta metálica brilhante ao redor):
    - Subfaixa superior `v ∈ [0.38, 0.96]`: Preço (branco `#f2f5f9`, traços `- / \` seguindo `priceSlopeEncoded`), `EMA(50)` (ciano `#86d8f0`, traços `- / \`), nuvem Bollinger (pontos `·` lilases `#b99cf5` em grade espaçada), coluna pontilhada `:` na barra do sinal, mira pulsante `*`/`+` em `--accent` (`#b6e66a`) e pulso luminoso viajando de `signalU` até a borda direita (`u > signalU`) acompanhando `pulseProgress`.
    - Separador em `v ≈ 0.34`: linha tracejada discreta `-`.
    - Subfaixa inferior `v ∈ [0.04, 0.30]`: limiar `30` tracejado `-`, curva `RSI(14)` prateada acendendo em `--accent` (`+`) abaixo de `30`, e mira `*` alinhada no mesmo `signalU`.
    - Células dentro de `uRuleRect` sem traço do gráfico mantêm o cromo do prisma atenuado (`~20%`) para garantir alto contraste sem criar caixa escura artificial.
    - Aplica `uLabelMask.r` para abrir canal óptico limpo atrás de `EMA(50)`, `RSI(14)`, `30` e `COMPRA`.
- **`SPECTRUM_PARTICLE_VERTEX` (`#teste`):**
  - Recebe `uTestData`, `uTestRect`, `uTestReveal` (`history, now, demo, orders`), `uTestMetrics` (`nowU, slotCount, stageStrength, isLive`) e `uTestOrderA` / `uTestOrderB` (`u, v, isBuy, active`).
  - Quando `stageStrength > 0.001`:
    - Na região da faixa temporal (com transição suave nas bordas), o fundo do leque à esquerda de `nowU` dessatura para prata/grafite técnico (`~22%` de saturação, brilho contido) e à direita de `nowU` mantém cor viva.
    - Na coluna de 1 célula em `nowU`: fenda vertical luminosa branca (`|` / `:`) revelada por `uTestReveal.y`.
    - Em cada slot de candle (consulta O(1) em `uTestData`): coluna central de pavio (`|` vertical) e corpo de 1–2 células (`+`/`-` prateados no histórico; `+` em `--green`/`--red` na Demo; última barra respira suavemente em `--accent` via `sin(uTime * 2.4)` quando `isLive > 0.5`).
    - Marcadores `*` verdes/vermelhos nos pontos de backtest (`history`) e ordens da Demo (`orders`), mais anéis concêntricos ASCII (`·` e traços tangentes `- / \`) expandindo-se ao redor das 2 ordens da Demo em O(1).
    - Continua respeitando `uLabelMask` já existente no shader para `BACKTEST`, `AGORA` e `DEMO`.

### 3. Reuso do atlas óptico WebGL (`ray-label-atlas.ts` e `engine.ts`)
- Adicionar `(` e `)` ao conjunto `MEDIUM_CHARACTERS` de `ray-label-atlas.ts` (ocupando apenas 2 das 10 vagas livres na grade `8×8` atual de 512×512 — zero memória adicional).
- Exportar função pura `composeStageLabelGlyphs(text: string, advancePx: number, weight?: RayLabelGlyphWeight)` que compõe glifos retos (`axis = (1, 0)`) e calcula largura da cápsula de máscara.
- Em `engine.ts`:
  - **Exclusividade limpa entre `#espectro` e `#prisma`/`#teste` (decisão técnica após revisão):** ajustar o fade do mercado no leque em `engine.ts` para `MARKET_FADE_IN_STOP = 2.70`, `MARKET_FADE_OUT_STOP = 3.30` e `MARKET_FADE_STOPS = 0.28`. Assim `#espectro` permanece em `100%` ao longo de todo `[2.70..3.30]`, zera completamente antes de `2.42` (fora de `#prisma`, que encerra em `2.40`) e antes de `3.58` (fora de `#teste`, que começa em `3.60`), eliminando também o vazamento anterior de ~11% das etiquetas/hover de moedas sobre `#teste` e garantindo que `labelMesh` e `labelMaskMesh` fiquem 100% ociosos fora de `#espectro`.
  - Em `#espectro`, `updateRayLabelInstances` segue inalterado (40 moedas).
  - Em `#prisma` e `#teste` (quando `!narrowQuery.matches` e `stageStrength > 0.001`), o mesmo pipeline (`labelMaskMesh` + `labelMesh`, sem aumentar buffers nem criar draw calls) renderiza os micro-rótulos retos da parada ativa (`EMA(50)`, `RSI(14)`, `30`, `COMPRA` ou `BACKTEST`, `AGORA`, `DEMO`), com a mesma física de sopro `uState` e canal óptico O(1) em `uLabelMask`, sem pulso de candle de moeda (`uCandleData` desacoplado quando `aPulse.x < 0` em `LABEL_GLYPH_VERTEX`).
  - Expor `setStageReveal(state: StageRevealState)` em `PrismScene` e `PrismSceneCanvas.client.vue` para o GSAP de `index.vue` animar cada fase em sincronia com os chips da regra e os passos do teste (e acionar `flashRays()` no fim do pulso de `#prisma`).

### 4. Limpeza da landing (`index.vue` e arquivos substituídos)
- Remover `<LandingRuleOverlay />`, `<LandingTestTimeline />`, `.landing-stage-art`, `stageArt`, `placeStageArt` e `SceneStage` da interface `SceneMarks` (simplificando `SceneMarks` para `{ opacity, hover }`).
- Remover `app/components/LandingRuleOverlay.vue`, `app/components/LandingTestTimeline.vue`, `app/utils/rule-illustration.ts`, `tests/rule-illustration.test.ts` e os documentos antigos do HUD em `docs/superpowers/`.

## O que fica para o plano
- Detalhamento das funções puras e testes unitários em `tests/stage-ascii.test.ts` e `tests/ray-label-atlas.test.ts` (disparo real da regra, banda de Bollinger sem funil, codificação RGBA8 das `DataTexture`, separação do vão `AGORA`, clamping seguro do retângulo em múltiplos viewports e composição dos rótulos de palco).
- Verificação de contratos dos shaders GLSL em `tests/prism-scene-shader.test.ts`.
- Inspeção visual ao vivo no navegador em `1440×900` e `1024×768` nas paradas `#prisma`, `#espectro` (garantindo zero regressão nas 40 moedas) e `#teste` (incluindo movimento do cursor sobre o ASCII e `prefers-reduced-motion`).
