# Lente ASCII no fundo de candles

## Por quê
Impacto visual, no estilo do bencho.dev: em volta do mouse, o tecido de candles vira uma grade de pontos e caracteres que se afastam do cursor e deixam um rastro. É decorativo e não serve para ler o mercado.

## Decisões do usuário
- Vale só para o fundo animado (`app/utils/candle-fabric/*`). O gráfico ECharts não muda.
- É uma lente em volta do cursor, não a tela toda em ASCII, e não tem botão para alternar.
- Na borda, pontos cujo tamanho segue o brilho. Perto do centro e no rastro, caracteres.

## Abordagens consideradas
- **Tela toda em ASCII em duas passadas.** Seria mais leve, mas o usuário preferiu a lente.
- **Alternar por botão.** Exigiria manter os dois caminhos.
- **Canvas 2D com `fillText`.** Lento em tela cheia e fora do motor que já existe.
- **Escolhida: a lente dentro do mesmo fragment shader.**

## Como funciona
- `model.ts` define `LENS_RADIUS_PX` (150), `LENS_CELL_PX` (9), `MAX_CURSOR_SPEED` e `getCursorVelocity`, que suaviza a velocidade do cursor e a limita ao máximo.
- `engine.ts` calcula a velocidade a cada quadro e a envia no uniform `uCursorVelocity`. Sem mouse, ela decai até zero.
- `shader.ts`:
  - A lente só é calculada perto do cursor.
  - Para cada pixel, olha a célula dele e as 8 vizinhas. Cada célula é empurrada para longe do cursor e arrastada no sentido do movimento, em no máximo uma célula.
  - A cor vem de `sampleChart`, que reproduz o candle ou a média móvel sem usar derivadas.
  - `glyphCoverage` desenha um ponto quando a energia é baixa. Quando é alta, desenha um traço na direção do fluxo (`- / | \`); no centro, `+` ou `*`.
- A mira tracejada antiga saiu: a lente faz agora o papel da interação com o cursor.
- A lente some sobre o cartão de login, antes da revelação da cor e com "reduzir movimento".

## Desempenho
O custo extra é de 9 amostras baratas por pixel, só dentro da lente. A qualidade adaptativa continua valendo.
