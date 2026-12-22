# Gráficos da landing em ASCII fino (#prisma e #teste)

Data: 2026-12-22. Aprovado pelo usuário.

## Contexto

Os dois gráficos da landing são legais, mas poderiam ser bem melhores. O que atrapalha hoje:

- **Curvas em degraus.** Cada glifo do gráfico é uma célula de 7 a 10 px da grade do prisma/leque.
- **#prisma apagado.** O trecho à direita do cursor do replay fica a 25% do brilho; as bandas de Bollinger quase não aparecem.
- **#teste vazio.** Velas de 1 coluna com vãos largos, lado ao vivo com uma linha fina e uma vela muito mais pesada que o resto.

O usuário escolheu **ASCII bem mais fino**, com uma camada de desenho só para os gráficos. A luz contínua (deixaria de ser ASCII) e a mesma grade com mais conteúdo (manteria os degraus) foram descartadas.

## Como vai ficar

**#prisma**
- O preço vira 30 velas com corpo e pavio; EMA(50) lisa por cima; Bollinger com borda fina e preenchimento lilás leve.
- RSI liso, com preenchimento só nas zonas: vermelho acima de 70, verde abaixo de 30.
- O futuro fica visível a cerca de 55%, e o cursor acende as velas ao passar.
- Venda e compra são o ponto alto: triângulo (▼ / ▲) junto da vela, linha tracejada até o RSI e a explosão atual do prisma.
- Uma margem à direita separa `EMA(50)`, `70` e `30` das curvas.

**#teste**
- Velas do backtest com corpo de 2 colunas finas e respiro regular.
- Lado ao vivo: curva de negócios lisa, com área preenchida entre ela e a abertura do minuto (verde acima, vermelho abaixo). A vela atual fica com 3 colunas finas.
- As hastes que abrem em AGORA ficam finas e discretas, para não parecerem parte do preço.
- **Compras e vendas do backtest passam a vir de uma regra real.** Hoje `pickHistoryMarks` escolhe topos e fundos já conhecidos, e ligar esses pontos sugeriria um lucro inventado. A nova regra é o fechamento cruzando a EMA(5), nos candles reais. Mostra no máximo os 2 últimos pares, ligados por um traço neutro, sem valor nem cor de ganho. Sem cruzamento, não há marca.

**Não muda:** textos e rótulos, tempos do replay e da lente, explosão e flash do prisma, ondas do leque, sopro do cursor fora da janela, posição dos gráficos e celular (onde seguem desligados).

## Implementação

### 2. Dados: `app/utils/prism-scene/stage-ascii.ts` (testes primeiro)
- `composeRuleAsciiData`: acrescentar as 30 velas. Abertura = fechamento anterior; pavios determinísticos com `createRandom`. Os fechamentos não mudam, então EMA, RSI e sinais seguem iguais. Incluir os pavios na escala vertical.
- Novas constantes `RULE_PLOT_MIN_U` / `RULE_PLOT_MAX_U` para a área das curvas. Aplicar a mesma conversão a velas, curvas, sinais, rótulos, cursor do replay e origem da explosão.
- Trocar as texturas de bytes por `Float32Array`. Com 8 bits, a altura anda em saltos de cerca de 1 px CSS, e a curva lisa tremeria.
- `pickHistoryMarks`: usar `ema` de `#shared/engine/indicators` com a regra acima e devolver também os pares.
- `CHART_CELL_PX` por qualidade: ponto de partida 4,5 / 5 / 6 px CSS, calibrado por captura de tela.

### 3. Shader novo: `app/utils/prism-scene/chart-shaders.ts`
- Um vertex shader comum (retângulo da janela) e dois fragment shaders: `RULE_CHART_FRAGMENT` e `TEST_CHART_FRAGMENT`.
- Velas, áreas, grade e marcas: um glifo por célula fina, reutilizando `GLSL_GLYPH` de `candle-fabric/shader.ts`.
- **Curvas:** um traço por coluna na altura exata e no ângulo real, sem encaixar na linha da grade nem em 45°. É isso que elimina os degraus sem reduzir os símbolos até virarem borrão.
- Recorte dos rótulos com `uLabelMask`; borda da janela suave. GLSL 1, sem `fwidth`, como os outros shaders.

### 4. Shaders atuais: `app/utils/prism-scene/shaders.ts`
- Tirar de `ASCII_PARTICLE_VERTEX` e `SPECTRUM_PARTICLE_VERTEX` só o desenho dos gráficos.
- Manter a limpeza da janela, flash, tremor, reflexo do scanner, aura e ondas.
- Faíscas de COMPRA/VENDA: extrair `getLabelSpark` para um trecho comum. Dentro da janela, a camada nova as desenha só em células vazias; fora dela, continuam nas partículas.

### 5. Motor: `app/utils/prism-scene/engine.ts`
- Dois `Mesh` com `PlaneGeometry`, entre o leque e os rótulos, visíveis só na própria parada.
- Compartilhar os objetos de uniform existentes, no padrão de `shareChartWindows`; `updateStageEngravings`, `updateRulePlayback` e `setTestMarket` continuam sendo os únicos a escrever neles.
- Texturas em `FloatType` com `NearestFilter`.
- Confirmar que os dois materiais entram em `compileShaders`, mesmo invisíveis, para não travar na primeira aparição.

### 6. Testes
- `tests/stage-ascii.test.ts`: velas coerentes (mínima ≤ corpo ≤ máxima), sinais inalterados, tudo dentro da área das curvas, regra real das marcas, série sem cruzamento, mercado parado.
- `tests/prism-scene-shader.test.ts`: uniforms e palavras reservadas dos shaders novos; mover para eles as verificações do desenho e das faíscas.

## Ajustes da calibração

- A escala vertical do #prisma segue as velas e as bandas. A EMA(50) entra pela borda de baixo; se contasse na escala, achataria as velas.
- O rótulo VENDA fica à esquerda da linha do sinal, no vão embaixo da subida, para não cobrir velas.
