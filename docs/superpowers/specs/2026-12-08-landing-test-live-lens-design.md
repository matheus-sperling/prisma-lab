# Lente do Presente em ASCII nativo com dados ao vivo da Binance na parada `#teste`

## Intenção e motivo
Substituir a linha do tempo estática atual da parada `#teste` (*"Testado antes, acompanhado depois"*) na landing pública por uma cena viva e com contraste imediato entre **ensaio no histórico (Backtest)** e **execução prática no mercado real (Conta Demo)**. Hoje, após ~1,4 s de entrada, `#teste` congela quase por completo e desenha os dois lados com os mesmos candles e os mesmos `+`, gerando a sensação de imagem parada sem impacto nem significado claro — além do paradoxo temporal de exibir seis candles *à direita* da linha `AGORA`.

A nova composição — **Lente do Presente com Abertura da Lente** — faz qualquer visitante perceber e sentir em poucos segundos que o Prisma Lab testa estratégias em dados históricos fechados e também coloca tudo na prática com dados atuais reais da Binance, sem recorrer a explosões artificiais (reservando a explosão de grãos exclusivamente para `#prisma`) e sem expor resultados de experimentos do TCC na página pública.

## Objetivos, não-objetivos e anti-objetivos
- **Objetivos:**
  - **Dois mundos visuais inconfundíveis separados por `AGORA`:**
    - **Esquerda (`BACKTEST`):** 18 candles reais fechados de 1 minuto do `BTC/USDT` (vindos da Binance) comprimidos em estética fria/monocromática de laboratório (contorno prata/grafite, fundo do leque dessaturado, grade discreta de pontos), varridos rapidamente (`1,75 s`) por um scanner vertical que desacelera suavemente (`easeOutCubic`) ao se aproximar de `AGORA`, acendendo brevemente as marcas históricas (`+` em ciano/lilás) ao cruzar cada ponto. *(18 velas garantem espaçamento limpo ≥ 1 célula ASCII mesmo em `1024×768` no tier `low`.)*
    - **Fronteira (`AGORA`):** fenda vertical luminosa em 1 coluna exata da grade ASCII. Assim que o scanner encosta em `AGORA`, duas hastes ópticas (`/` e `\`) se abrem suavemente (`easeOutExpo`, ~680 ms) a partir da altura exata do último fechamento histórico (*origin awareness*), descortinando em recorte vertical expansivo a câmara ampliada da direita.
    - **Onda cromática silenciosa em todo o leque (zero explosão):** sincronizada com a abertura da lente, a limpeza escura do fundo fica restrita ao interior de `uTestRect`, enquanto a dessaturação à esquerda de `AGORA` e a frente cromática que devolve a cor iridescente à direita varrem **todo o leque visível em volta do gráfico** (moduladas por `testStrength` para entrar e sair suavemente na rolagem), sem arremessar nem explodir partículas.
    - **Direita (`• DEMO · AO VIVO`):** micro-zoom com escala vertical própria focado no **minuto atual real do `BTC/USDT`** — exibindo a curva contínua dos últimos 36 negócios/ticks reais (traços `- / \` orientados pelo declive, coloridos em verde acima da abertura do minuto e vermelho abaixo), uma linha horizontal viva do preço atual com mira pulsante `*`, e o **candle real deste minuto se formando em tempo real** em corpo largo e luminoso. Cada negócio real chegando pelo WebSocket da Binance atualiza o preço, movimenta visivelmente a curva/candle na micro-escala e gera um cintilar sutil verde/vermelho no laser do preço e na borda direita de todo o leque visível.
    - **Confirmação de ordem Demo ilustrativa (precisão, sem explosão):** após a lente abrir, a cada ~6,5 s uma confirmação ilustrativa alternando compra e venda trava um retículo limpo de foco (`|` fechando suavemente em volta de `*` em ~280 ms) acompanhado do micro-rótulo óptico compacto `COMPRA · DEMO` / `VENDA · DEMO` (em tamanho secundário `10,5 px`, posicionado na margem da zona de ticks sem apagar o candle vivo).
    - **Continuidade após abrir:** depois que a lente abre pela primeira vez, o lado direito permanece **continuamente vivo** acompanhando a Binance (inclusive virando o candle de verdade quando o minuto fecha no WebSocket `kline_1m`); a cada ~8 s o scanner refaz apenas uma varredura silenciosa no lado esquerdo do histórico para reforçar o contraste passado-rápido vs presente-vivo sem jamais apagar nem reiniciar a direita.
  - **Rótulos ópticos WebGL dinâmicos sem memória extra de atlas e sem colisão em `1024×768`:** reaproveitar `labelMesh` e `labelMaskMesh` com recorte O(1) em `uLabelMask`, adicionando apenas 3 caracteres (`:`, `/`, `•` em `MEDIUM_CHARACTERS`) nos 8 espaços livres da grade `8×8` existente de `ray-label-atlas.ts` e suportando dois tamanhos de fonte por rótulo (`primary` = `12,5 px`, `secondary` = `10,5 px`):
    - Topo esquerdo (`u = 0.01, v = 0.98`, `left`, `primary`): `BACKTEST`
    - Base na fenda (`u = 0.51, v = 0.02`, `center`, `primary`): `AGORA`
    - Topo direito (`u = 0.99, v = 0.98`, `right`, `primary`): `• DEMO · AO VIVO` (ou `DEMO · AO VIVO` antes de conectar / em retângulo `< 420 px`)
    - Base direita (`u = 0.99, v = 0.02`, `right`, `secondary`): `BTC 96.418,20 · 00:42` quando conectado (cai para `BTC 96.418,20` se o retângulo for `< 420 px`, garantindo folga > 40 px de `AGORA` em `1024×768` e `768 px`), ou `CONECTANDO BINANCE` enquanto conecta.
    - Confirmação de ordem (dentro da zona de ticks, `secondary`): `COMPRA · DEMO` / `VENDA · DEMO`.
  - **Fallback limpo e honesto:** se a API/WebSocket da Binance falhar ou ainda estiver conectando, a geometria da cena renderiza imediatamente com uma série determinística local (sem buraco nem tela vazia), mas **nunca exibe cotação numérica inventada** (mostra `CONECTANDO BINANCE` até chegar o dado real).
  - **Acessibilidade e responsividade:** `prefers-reduced-motion: reduce` exibe a lente já aberta de imediato (`STILL_TEST_PLAYBACK`, sem WebSocket, sem varredura nem pulso contínuo), omite o rótulo de conexão/cotação (`CONECTANDO BINANCE` não fica preso na tela), mantém os rótulos estáticos limpos (`BACKTEST`, `AGORA`, `DEMO`) e deixa um retículo estático de `COMPRA · DEMO` visível (espelhando `STILL_RULE_PLAYBACK` em `#prisma`); telas `<= 720px` (`uIsNarrow`) mantêm a ilustração desligada e não abrem o WebSocket do `#teste`.
- **Não-objetivos:**
  - Exibir métricas reais de lucro, retorno, win rate ou resultados dos experimentos do TCC na landing (mantendo a regra de `app/utils/landing-content.ts`: resultados ficam dentro do laboratório).
  - Tornar `#teste` clicável, interativo por hover de cartão ou com controles HTML sobre o canvas.
  - Alterar as demais paradas (`#abertura`, `#luz`, `#prisma`, `#espectro`, `#autoria`, `#porta`).
- **Anti-objetivos:**
  - Usar explosão de partículas, tremor de tela ou `uBurstState` em `#teste` (decisão explícita do usuário: explosão briga com `#prisma` e não combina com transição para o ao vivo).
  - Adicionar overlays HTML/SVG flutuando sobre o canvas WebGL em `#teste`.
  - Inventar ou simular um valor numérico de preço do BTC no rótulo quando a Binance não respondeu.
  - Iterar candles ou ticks em laços dentro do vertex/fragment shader (toda amostragem no shader deve continuar estritamente O(1) via `DataTexture` e uniforms).
  - Replicar `three.js` fora de `app/utils/prism-scene/engine.ts`.

## Restrições
- Apenas `app/utils/prism-scene/engine.ts` pode importar `three`. Toda a geração de fallback, normalização das séries reais, empacotamento das `DataTexture`, máquina de estados de reprodução da lente e formatação dos rótulos vive em módulos puros TypeScript (`app/utils/prism-scene/stage-ascii.ts` e `app/utils/prism-scene/ray-label-atlas.ts`), sem `three` nem DOM, 100% testáveis no Vitest.
- Shaders compatíveis com GLSL ES 1.00 do `THREE.ShaderMaterial` (sem `#version`, `fwidth`, `in`/`out`, palavras reservadas GLSL ou indexação dinâmica de arrays).
- Todos os recursos GPU criados (incluindo a nova `DataTexture` de ticks `uTestTicks`) devem ser registrados via `this.track(...)` e descartados em `discard()`.
- Nenhuma reatividade Vue por quadro: o feed da Binance faz throttle das atualizações de ticks (~220 ms) e empurra os snapshots imperativamente para `PrismScene` via `defineExpose` de `PrismSceneCanvas.client.vue` (mesmo padrão de `setStageReveal`).
- Seguir integralmente `AGENTS.md`: identificadores, tipos, funções, arquivos, uniforms e rotas em inglês (sem contrações; seguindo o glossário do domínio); comentários, textos de tela e commits em pt-BR; `npm test` e `npm run typecheck` verdes antes do commit e push na `main`.

## Abordagens consideradas

### Layout da cena
1. **Lente do Presente (escolhida):** 18 velas históricas comprimidas e frias à esquerda → fenda `AGORA` abrindo como lente óptica → micro-zoom à direita no minuto atual real do `BTC/USDT` (esteira de 36 ticks + candle real em formação). *Motivo:* resolve o paradoxo cronológico de velas "depois de AGORA", dá leitura imediata em menos de 1 segundo e garante escala vertical própria na direita para que cada tick real de $5–$15 na Binance produza movimento nítido na grade ASCII. *Troca:* o lado Demo vira um monitor ao vivo do minuto atual em vez de uma fila de várias velas fechadas.
2. **Ruptura para a Prática (descartada):** linha contínua de candles (histórico frio à esquerda → barreira `NA PRÁTICA` → 6 candles recentes coloridos à direita). *Troca:* escala vertical única entre todas as 26 barras faz variações reais pequenas do BTC mal deslocarem 1 célula ASCII.
3. **Dois Planos — Ensaio em Cima, Prática em Baixo (descartada):** duas faixas horizontais empilhadas. *Troca:* quebra o eixo esquerda→direita do texto (*"Testado antes, acompanhado depois"* e `Backtest — Experimento`) e espreme a altura útil (~286 px).

### Transição de Backtest → Demo Ao Vivo
1. **A · Abertura da Lente (escolhida pelo usuário):** o scanner freia suavemente (`easeOutCubic`) ao alcançar `AGORA`; duas hastes ópticas (`/`, `\`) se abrem em diafragma (`easeOutExpo`) a partir do preço de fechamento da última vela histórica, descortinando o zoom ao vivo enquanto uma onda cromática silenciosa devolve as cores do arco-íris no leque — e as ordens Demo usam retículo limpo de foco sem explosão. *Motivo:* linguagem 100% óptica alinhada ao prisma, sem pirotecnia e sem competir com a explosão de `#prisma`.
2. **B · Desdobramento da Vela (descartada):** uma vela nasce na largura comprimida em `AGORA` e se estica horizontalmente até a direita. *Troca:* mais mecânica, com risco de serrilhado na grade discreta de células ASCII durante o esticamento horizontal.
3. **C · Engate no Ao Vivo (descartada como transição principal; incorporado o detalhe sutil do pulso por tick real):** ignição vertical da fenda `AGORA` travando `● AO VIVO`. *Troca:* abertura menos marcante do que a lente óptica, embora o cintilar discreto no laser/borda a cada negócio real da Binance agregue muito à sensação de dado ao vivo e por isso entra como ação secundária na Opção A.

## Decisões de design e arquitetura técnica

### 1. Feed público da Binance para `#teste` (`app/composables/useLiveTestMarket.ts`)
- Conecta exclusivamente aos endpoints públicos da Binance (sem chave, mesmo domínio já usado em `useLiveTickers.ts` e `useHourlyCandles.ts`):
  - **Semente inicial (REST):** ao ativar, busca em paralelo:
    - `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=19` → os primeiros 18 candles fechados viram o histórico do Backtest; o 19º vira o candle vivo em formação (`openTime`, `closeTime`, `open`, `high`, `low`, `close`).
    - `https://api.binance.com/api/v3/aggTrades?symbol=BTCUSDT&limit=36` → preenche imediatamente a curva de 36 ticks reais para o zoom ao vivo nascer já populado (se `aggTrades` falhar, interpola o rastro inicial a partir do OHLC real do candle atual).
  - **Fluxo ao vivo (WebSocket combinado):** `wss://stream.binance.com:443/stream?streams=btcusdt@kline_1m/btcusdt@aggTrade`
    - Mensagens `kline` atualizam `open`, `high`, `low`, `close`, `openTime`, `closeTime` do candle atual. Quando `k.x === true` (fechamento real de um minuto) ou `k.t > liveCandle.openTime`, o candle anterior é promovido para o fim dos 18 candles históricos (descartando o mais antigo) e o novo minuto assume como `liveCandle`.
    - Mensagens `aggTrade` atualizam o último preço, direção do tick (`+1` alta / `-1` queda) e empilham no buffer circular de 36 ticks.
    - Throttle de emissão (`COMMIT_MS = 220` ms) evita trabalho excessivo de CPU/GPU em picos de liquidez, preservando resposta imediata (< 250 ms).
    - Reconexão com backoff exponencial até `30 s` e limpeza total ao sair da janela ativa (`activeStop >= 3 && activeStop <= 5`, desligado em `isReduced` ou `<= 720px`) ou ao desmontar.
- **Formato de snapshot entregue ao motor (`TestLiveMarketSnapshot`):**
  ```ts
  export interface TestCandle {
    open: number
    high: number
    low: number
    close: number
    openTime: number
    closeTime: number
  }

  export interface TestLiveMarketSnapshot {
    /** true somente quando há dados reais recebidos da Binance; false no fallback determinístico. */
    isLiveConnected: boolean
    /** Exatamente 18 candles fechados de 1 min. */
    historyCandles: readonly TestCandle[]
    /** Candle atual de 1 min em formação. */
    liveCandle: TestCandle
    /** Últimos 36 preços de negócios (do mais antigo ao mais recente). */
    ticks: readonly number[]
    /** Direção do último negócio real (+1 alta, -1 queda, 0 neutro). */
    lastTickDirection: -1 | 0 | 1
    /** Timestamp (performance.now / epoch ms) do último negócio para acionar o pulso visual. */
    lastTickTime: number
  }
  ```

### 2. Módulo puro `app/utils/prism-scene/stage-ascii.ts`
- **Constantes de geometria da Lente do Presente:**
  - `TEST_HISTORY_BARS = 18`
  - `TEST_TICK_SAMPLES = 36`
  - `TEST_SPLIT_U = 0.51` (posição da fenda `AGORA`)
  - Faixa histórica: `u ∈ [0.02, 0.475]` (18 colunas igualmente espaçadas, 1 coluna de célula ASCII por vela — espaçamento confortável mesmo em `1024×768`)
  - Cone óptico da lente: `u ∈ [0.51, 0.575]` (hastes `/` e `\` saindo de `(TEST_SPLIT_U, lastHistCloseV)` até `(0.575, apertureTopV)` e `(0.575, apertureBottomV)`)
  - Câmara ao vivo (`DEMO`): `u ∈ [0.575, 0.985]` — curva de 36 ticks em `u ∈ [0.575, 0.865]`, candle real em formação em `u = 0.93` (corpo largo de 3 colunas de célula ASCII: `center - 1, center, center + 1`)
- **Empacotamento O(1) para a GPU (`composeTestLensAsciiData(snapshot?: TestLiveMarketSnapshot)`):**
  - Quando `snapshot` é omitido ou inválido, usa `composeFallbackTestMarket()` determinístico (18 velas + 1 vela viva + 36 ticks) com `isLiveConnected: false`.
  - **`historyTexels` (`18 × 2` RGBA8, `NearestFilter`):**
    - Linha 0 (`y = 0`): `R = bodyBottomNorm`, `G = bodyTopNorm`, `B = wickBottomNorm`, `A = wickTopNorm` normalizados para `[0.16..0.84]` pelo `min/max` exclusivo das 18 velas históricas.
    - Linha 1 (`y = 1`): `R = 255` (hasCandle), `G = close >= open ? 255 : 0`, `B = 0`, `A = markCode` (`0` sem marca, `128` compra, `255` venda). As marcas históricas (3 a 4 pontos bem distribuídos) são derivadas de extremos locais reais sobre os fechamentos das 18 velas (reproduzindo verificações de backtest sobre os dados reais, sem nenhum cálculo de PnL/resultado).
  - **`tickTexels` (`36 × 1` RGBA8, `NearestFilter` com interpolação linear horizontal de 2 texels no shader):**
    - Micro-escala vertical própria calculada sobre `[min(liveCandle.low, ...ticks), max(liveCandle.high, ...ticks)]` com margem mínima de amortecimento (`>= 0.015%` do preço) para evitar ruído extremo quando o preço está absolutamente parado e garantir deslocamento visível em oscilações normais de $5–$15 do BTC.
    - `R = tickNorm` (`[0.18..0.82]`), `G = slopeEncoded` (`0.5 + clamp(slope, -1, 1) * 0.5`), `B = tick >= liveCandle.open ? 255 : 0`, `A = 255`.
  - **Metadados retornados:** `lastHistoryCloseV` (altura normalizada do fechamento da 18ª vela na fenda `AGORA`), `liveCandleNorm` (`{ openV, closeV, lowV, highV, isUp }`), `livePrice` (`number | null` — `null` se `!isLiveConnected`), `liveCloseTime` (`number`), `isLiveConnected`.
- **Máquina de estados pura de reprodução (`getTestLensPlaybackFrame(elapsedSeconds)`):**
  - `TEST_LENS_SCAN_SECONDS = 1.75`: varredura inicial acelerada com desaceleração `easeOutCubic(t)` até `AGORA`.
  - `TEST_LENS_OPEN_SECONDS = 0.68`: abertura da lente com `easeOutExpo(t)` logo após `elapsed >= 1.75`, acompanhada de `chromaticFront = openEase * 1.25`.
  - `TEST_LENS_RESWEEP_START_SECONDS = 6.2` e `TEST_LENS_RESWEEP_PERIOD_SECONDS = 8.0`: após a lente abrir, o lado direito permanece fixo em `openEase = 1` enquanto o scanner faz novas passadas silenciosas só na esquerda (1,75 s a cada 8,0 s).
  - `TEST_ORDER_FIRST_DELAY_SECONDS = 1.8`, `TEST_ORDER_PERIOD_SECONDS = 6.5`, `TEST_ORDER_DURATION_SECONDS = 2.6`: confirmação ilustrativa periódica alternando `'buy'` / `'sell'`, devolvendo `{ orderAge, orderSide }` (`orderAge = -1` fora da janela).
  - Constantes explícitas de estado ocioso e estático:
    - `IDLE_TEST_PLAYBACK`: `{ scanU: 0, isScanning: false, isFirstScan: true, openEase: 0, chromaticFront: 0, orderAge: -1, orderSide: 'buy' }` (lente fechada antes da entrada, evitando qualquer flash aberto).
    - `STILL_TEST_PLAYBACK` (para `prefers-reduced-motion`): `{ scanU: 1, isScanning: false, isFirstScan: false, openEase: 1, chromaticFront: 1.25, orderAge: 0.9, orderSide: 'buy' }` (lente aberta de imediato com retículo estático de `COMPRA · DEMO`, espelhando `STILL_RULE_PLAYBACK`).
  - Função auxiliar `formatTestLivePriceLabel(price: number, closeTimeMs: number, nowMs: number, isCompact: boolean)`: formata `BTC 96.418,20 · 00:42` (ou `BTC 96.418,20` quando `isCompact`) em pt-BR, com contagem regressiva travada em `00:00..00:59`.
- **Compatibilidade em `StageRevealState`:** adicionar `testPlayback: number` (`0` antes da entrada, `1` disparado pelo GSAP logo no início de `#teste`, `1` em `COMPLETE_STAGE_REVEAL` / `DEFAULT_STAGE_REVEAL`).

### 3. Expansão do atlas óptico (`app/utils/prism-scene/ray-label-atlas.ts`)
- Acrescentar `:/•` ao final de `MEDIUM_CHARACTERS` (23 caracteres) → **59 de 64 células** da grade `8×8` atual (zero alocação extra de textura, sem alterar a posição de nenhum glifo existente nos testes).
- Ajustar `getCharacterAdvance` para `:` (`0.74`), `/` (`0.90`), `•` (`0.96`).
- Adicionar `size?: 'primary' | 'secondary'` em `StageLabelSpec` (padrão `'primary'` = `STAGE_LABEL_FONT_SIZE_PX = 13`, `'secondary'` = `STAGE_LABEL_SECONDARY_FONT_SIZE_PX = 10.5` — mesmo tamanho já validado nas siglas de `#espectro`) para garantir hierarquia e zero colisão em `1024×768` e `768 px`.

### 4. Shader `SPECTRUM_PARTICLE_VERTEX` (`app/utils/prism-scene/shaders.ts`)
- Uniforms do bloco `#teste` (sem laços por vela ou por tick — estritamente O(1) por célula):
  - `uTestData` (`sampler2D`, `18 × 2` RGBA8)
  - `uTestTicks` (`sampler2D`, `36 × 1` RGBA8)
  - `uTestRect` (`vec4`: `minX, minY, width, height`)
  - `uTestReveal` (`vec4`: `historyReveal, nowReveal, demoReveal, orderReveal`)
  - `uTestMetrics` (`vec4`: `splitU, historyCount, stageStrength, isLive`)
  - `uTestLens` (`vec4`: `scanU, openEase, lastHistCloseV, isScanning`)
  - `uTestLiveCandle` (`vec4`: `openV, closeV, lowV, highV`)
  - `uTestLivePulse` (`vec4`: `tickFlashSigned, tickWaveAge, orderAge, orderSide`)
- Renderização por célula dentro/em volta de `uTestRect`:
  1. **Escopo espacial desacoplado — fundo do leque inteiro + onda cromática silenciosa:**
     - **Limpeza interna do palco (`inRectClear`):** restrita ao interior de `uTestRect` (`bandFadeX * bandFadeY`) para abrir contraste escuro limpo atrás dos candles e da curva de ticks.
     - **Dessaturação + onda cromática + cintilar de ticks:** aplicados sobre **todo o leque colorido visível** (acima, abaixo e até `uResolution.x`), modulados por `testStrength` para transição suave durante a rolagem. À esquerda de `splitScreenX` (`uTestRect.x + splitU * uTestRect.z`), o leque dessatura `88%` para prata/grafite técnico; à direita de `splitScreenX`, `rightFrac = clamp((home.x - splitScreenX) / max(1.0, uResolution.x - splitScreenX), 0.0, 1.0)` recebe a onda cromática suave guiada por `openEase * 1.25` devolvendo a iridescência plena (com leve brilho na frente enquanto abre) e o cintilar sutil verde/vermelho na borda direita (`rightFrac > 0.65`) a cada negócio real via `tickWaveAge` e `tickFlashSigned`. Zero deslocamento explosivo.
  2. **Lado esquerdo (`BACKTEST`):** grade de pontos discretos (`·`) em 4 níveis horizontais, 18 candles históricos em contorno frio (`·` fino nos pavios, `:` / `-` no corpo em prata, acendendo em azul-gelo perto de `scanU`), marcas `+` em ciano/lilás nas barras já varridas, e feixe vertical `|` do scanner com rastro tênue atrás dele enquanto `isScanning > 0.5`.
  3. **Fenda `AGORA` e hastes da lente óptica:** coluna vertical de 1 célula em `splitU` (`|` / `:` com nó `+` em `--accent` na altura exata de `lastHistCloseV`), mais duas diagonais ópticas (`/` subindo e `\` descendo) ligando `(splitU, lastHistCloseV)` às bordas superior/inferior do recorte vertical `apertureBottomV..apertureTopV` conforme `openEase` cresce de `0 → 1`.
  4. **Lado direito (`DEMO · AO VIVO`):** controlado por `demoGate = demoReveal * openEase` e recortado verticalmente por `[apertureBottomV, apertureTopV]` (abrindo suavemente da altura do último fechamento histórico!):
     - Curva contínua dos 36 ticks lida em O(1) por interpolação horizontal de 2 texels em `uTestTicks`, desenhada com traços orientados `- / \` em verde (acima da abertura) ou vermelho (abaixo), com gradiente de recência da esquerda para a direita.
     - Linha horizontal pontilhada viva (`·`) no nível exato de `closeV` (piscando suavemente verde/vermelho conforme `tickFlashSigned`) e mira pulsante `*` na ponta direita da curva de ticks.
     - Candle real em formação em `u = 0.93`: pavio fino central (`|`) e corpo largo de 3 colunas de célula ASCII em verde/vermelho luminoso (espessura grossa via `artBrightness = 4.5`).
     - Retículo de confirmação de ordem Demo (quando `orderAge ∈ [0..2.6]` e `orderReveal > 0.01`): centro `*` + duas barras verticais `|` fechando horizontalmente de fora para dentro (`easeOutExpo` em 280 ms) na cor da ordem — limpo, sem explosão.
  5. **Legibilidade sob o cursor:** suaviza o sopro do cursor (`uState`) dentro do retângulo do gráfico (`chartHold`) para que a curva de ticks e o candle ao vivo fiquem sempre nítidos enquanto o leque colorido ao redor continua respondendo ao cursor como areia luminosa.

### 5. Integração e sincronia GSAP (`engine.ts`, `PrismSceneCanvas.client.vue` e `index.vue`)
- `PrismScene` recebe método imperativo `setTestMarket(snapshot: TestLiveMarketSnapshot)`: atualiza `testDataTexture` (`18 × 2`) e `testTicksTexture` (`36 × 1`) in-place (sem realocar texturas GPU!), atualiza os metadados da lente e registra o pulso de tick quando chega um negócio novo (`lastTickTime` mudou).
- **Propriedade única da abertura entre GSAP e o shader (zero flash / zero atraso duplo):**
  - Em `index.vue` (`composeDetailTimeline` de `#teste`):
    - `t = 0.0 s`: `onStart` zera `testState` (`HIDDEN_TEST_REVEAL`, com `testPlayback: 0` → `IDLE_TEST_PLAYBACK` fechado).
    - `t = 0.25 s`: revela `testHistory: 1` (`0.4 s`), `testNow: 1` (`0.35 s`) e **liga `testPlayback: 1` imediatamente**, iniciando o scanner de `1,75 s` em paralelo com a entrada do passo HTML `Backtest (no histórico)` (`0.35 s`) e do traço de ligação (`0.55 s`).
    - `t = 1.95 s` (exatamente quando o scanner alcança `AGORA` em `0.25 + 1.75 = 2.0 s`): revela o passo HTML `Experimento (na conta Demo)` e fixa `testDemo: 1`, `testOrders: 1`. Como tanto o shader quanto os rótulos da direita multiplicam a opacidade por `openEase`, a lente óptica é a única fonte de verdade da abertura — nada aparece flutuando antes da fenda abrir nem apaga depois.
- Em `updateStageEngravings`: ao entrar em `TEST_STOP` com `testPlayback > 0.5`, inicia `testPlaybackStartTime` (reseta ao sair de `TEST_STOP`), calcula `getTestLensPlaybackFrame`, envia os uniforms e monta a lista dinâmica de rótulos em `updateStageLabelInstances` (omitindo `CONECTANDO BINANCE` em `isReduced`, alternando `isCompact` abaixo de `420 px` CSS, e modulando os rótulos da direita por `openEase`).
- Em `index.vue`: `useLiveTestMarket()` inicia automaticamente quando `activeStop >= 3 && activeStop <= 5 && !isReduced && !isNarrow` e empurra cada snapshot para `sceneCanvas.value?.setTestMarket(snapshot)` via watcher de `shallowRef` (no máximo ~4–5 vezes/s, zero reatividade por quadro).

## O que fica para o plano
- Divisão em tarefas incrementais com TDD (`tests/stage-ascii.test.ts`, `tests/ray-label-atlas.test.ts`, `tests/prism-scene-shader.test.ts` e novo `tests/live-test-market.test.ts` cobrindo normalização de candles/ticks da Binance, virada de minuto `k.x === true`, fallback offline sem preço inventado, máquina de estados da lente com desaceleração e abertura, novos glifos do atlas e contrato GLSL O(1)).
- Inspeção visual ao vivo no navegador (dev server local) em `1440×900` e `1024×768` na parada `#teste` verificando conexão real da Binance, abertura da lente sem explosão, atualização dos ticks, regressão zero em `#prisma` e `#espectro`, `prefers-reduced-motion` e viewport estreito (`<= 720px`).
- Validação completa (`npm test` e `npm run typecheck`) antes de commit e push na `main`.
