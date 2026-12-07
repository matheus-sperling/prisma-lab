# Cartão de vidro "Prisma Lapidado" no leque da landing

## Intenção e motivo
Melhorar o visual e a legibilidade do cartão flutuante (`.landing-ray-card` em `app/pages/index.vue`) que acompanha o cursor sobre os 40 raios na parada `#espectro` da landing pública. Hoje ele é uma caixa escura genérica toda em monoespaçada, com um sparkline solto e "24 h" repetido em dois lugares; o objetivo é transformá-lo num cartão de vidro fumê lapidado coerente com a linguagem visual do Prisma Lab (`main.css`, `AccessScreen.vue`, ícones de moedas e cores espectrais dos raios).

## Objetivos, não-objetivos e anti-objetivos
- **Objetivos:** material de vidro fumê translúcido com feixe vertical na cor do raio sob o cursor; hierarquia clara com ícone real da moeda, nome, posição no portfólio (`#rank`), preço em `Geist` tabular e variação 24 h; minigráfico em cavidade escurecida com linha de abertura, preenchimento em degradê, marcador do ponto atual e faixa Mín/Máx de 24 h; posicionamento seguro contra corte nas bordas verticais e barra superior; estados limpos enquanto cotação ou candles carregam.
- **Não-objetivos:** tornar o cartão clicável ou interativo (segue `pointer-events: none` como leitura ao passar o cursor), exibir métricas de backtest/estratégia na landing, alterar o canvas WebGL ou o comportamento mobile (onde `.landing-marks` continua oculto).
- **Anti-objetivos:** criar requisições de rede extras; inventar números ou faixas falsas quando o fluxo ainda não entregou dados; gerar salto de largura/altura ao trocar de raio ou quando os candles chegam; reintroduzir reatividade do Vue por quadro no posicionamento.

## Restrições
- Manter zero reatividade do Vue por quadro em `handleSceneMarks` (posição e classe `.is-flipped` aplicadas diretamente no nó DOM).
- Usar somente dados reais já presentes no projeto: `PORTFOLIO` (`name`, `rank`, `asset`), ícones em `public/coins/*.webp` (via `CoinAvatar`), `getPrismColor` para a cor do raio, `useLiveTickers` (estendendo para ler `high`/`low` já enviados por `@miniTicker` e `ticker/24hr?type=MINI`) e `useHourlyCandles`.
- Respeitar contraste WCAG ≥ 4.5:1 sobre os raios ASCII em movimento e `prefers-reduced-motion`.
- Seguir convenções do `AGENTS.md` (código/classes em inglês, textos/comentários em pt-BR, testes + typecheck antes de commit e push na `main`).

## Abordagens consideradas
- **A · Lâmina Prismática:** vidro fumê com anel prismático de 1 px (igual ao `AccessScreen.vue`), pílula de variação e faixa mín/máx no rodapé. *Troca:* visual mais próximo da tela de login, menos instrumental que o laboratório.
- **B · Cristal Translúcido:** vidro bem transparente e mais compacto, sem nome completo nem mín/máx. *Troca:* deixa o fundo aparecer mais, mas sacrifica contexto da moeda e leitura de amplitude.
- **C · Prisma Lapidado (escolhida pelo usuário):** vidro fumê técnico (`backdrop-filter: blur(24px) saturate(1.4)`), feixe vertical lapidado de 2 px na cor espectral do raio na lateral voltada ao cursor, cabeçalho com ícone + par + posição `#rank`, preço em `Geist` + nome completo e variação alinhada à direita, gráfico numa cavidade escurecida com `Mín` / `Máx` e rodapé `Ao vivo` / `Binance`. *Motivo:* entrega o efeito de vidro desejado com leitura técnica precisa e contraste alto sobre os glifos ASCII coloridos.

## Decisões de design e escolhas técnicas
- **Feixe espelhável (`.is-flipped`):** por padrão o feixe de 2 px e o leve banho de cor (`--ray-rgb`) ficam na borda esquerda (voltada ao raio). Quando o cartão vira para a esquerda perto da borda direita da tela, `.is-flipped` espelha o feixe e o degradê para a borda direita.
- **Clamping vertical e proteção da barra superior:** `handleSceneMarks` limita a coordenada `y` do cartão dentro de uma margem segura (abaixo de `.landing-topbar` e acima da borda inferior da janela) usando função pura testável.
- **Geometria do minigráfico (`app/utils/sparkline.ts`):** adicionar `composeSparklineGeometry` (mantendo `composeSparklinePath` intacto) retornando `linePath`, `areaPath`, `openY` e o ponto final `{ x, y }` para a linha tracejada de abertura, área em degradê e marcador luminoso.
- **Amplitude 24 h (`useLiveTickers.ts`):** ler `highPrice`/`lowPrice` (REST) e `h`/`l` (WebSocket) já entregues pela Binance em `LiveTicker` (`high: number | null`, `low: number | null`), com fallback limpo (sem inventar valores) quando indisponíveis.
- **Estabilidade visual:** largura fixa (`15.25rem`), nomes longos truncados com reticências em 1 linha (`text-overflow: ellipsis`), altura reservada na cavidade do gráfico enquanto os candles carregam e `color-mix(in oklab, ...)` nas misturas translúcidas.

## O que fica para o plano
- Detalhamento das funções puras e testes unitários (geometria do sparkline, posicionamento/clamping do cartão, parsing de `high`/`low` do ticker).
- Verificação visual no navegador real (desktop/estados de alta, queda, borda direita e bordas topo/fundo) e revisão de código antes de fechar.
