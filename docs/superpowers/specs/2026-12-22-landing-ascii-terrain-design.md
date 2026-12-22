# Fundo da landing: relevo em ASCII

Data: 2026-12-22. Aprovado pelo usuário.

## Contexto

O fundo da landing é preto liso (#07080a). Já houve candles em ASCII (05/12) e névoa (06/12); a névoa saiu porque o degradê escuro formava anéis em 8 bits. O pedido é um fundo marcante em ASCII.

Escolhas do usuário:
- **Tema:** relevo do mercado. Montanhas em símbolos finos que se movem devagar, acesas pela luz do prisma.
- **Presença:** discreta durante a leitura, mais visível na abertura.

## Como vai ficar

- Uma cadeia de montanhas no horizonte e um terreno baixo sob o prisma, no mesmo espaço 3D da cena. A rolagem da página muda o ponto de vista de verdade: na abertura se vê o horizonte; no espectro e no teste, o relevo de cima.
- **Luz:** encostas perto do feixe acendem em branco frio; perto do leque, nas cores dos raios. Longe da luz, só pontos quase pretos.
- **Símbolos:** pontos nas áreas escuras e traços `- / | \` que acompanham a encosta nas claras. Sem `+` e `*`, que ficam só para o prisma.
- **Movimento:** o terreno desliza bem devagar. Com "reduzir movimento", fica parado.
- **Entrada:** nada aparece durante o loading. O relevo acende junto com o feixe e o leque.
- **Limpeza:** nenhum símbolo do fundo aparece dentro do prisma, sobre o feixe e o leque, nem atrás dos gráficos e rótulos.

**Não muda:** textos, loading, prisma, feixe, leque, gráficos, câmera, véu e login. O fundo não reage ao cursor, para o sopro do prisma continuar especial. As montanhas são inventadas, não representam dados reais, e nenhum texto dirá o contrário. Sem WebGL, continua a versão atual.

## Abordagem

**Escolhida: relevo 3D calculado uma vez por símbolo.** Um passe pequeno, com um pixel por célula, calcula relevo e luz. Outro, em tela cheia, desenha os símbolos. É o mesmo princípio do prisma: custa pouco e acompanha a câmera.

Descartadas:
- **Camadas 2D de silhuetas:** mais baratas, mas não acompanham a câmera quando ela gira.
- **Malha 3D com muitos vértices:** mais pesada e com serrilhado no horizonte.

## Implementação

### 2. Regras puras, testes primeiro: `app/utils/prism-scene/model.ts`
- `TERRAIN_PRESENCE`, um valor por parada. Ponto de partida: `[1, .45, .35, .4, .35, .5, 0]`.
- `getTerrainPresence(progress)`, com a mesma transição suave da câmera.
- `TERRAIN_BASE_Y` (cerca de -5) e `getTerrainCeiling(distance)`: relevo baixo até cerca de 22 unidades do prisma, com picos só depois disso.
- Mesma célula do prisma e do leque (`PRISM_CELL_PX`): os símbolos das camadas nunca se cruzam pela metade.

### 3. Shaders: novo `app/utils/prism-scene/terrain-shaders.ts`
- `TERRAIN_FIELD_FRAGMENT`: um raio por célula percorre o relevo (até 48 passos, 3 oitavas, menos detalhe ao longe).
  - A luz vem da distância do ponto até a linha do feixe e até o leque.
  - `rgb` guarda a cor; `a` guarda energia e uma das 4 direções do traço.
- `TERRAIN_GLYPH_FRAGMENT`: lê a célula e desenha com `GLSL_GLYPH` (`candle-fabric/shader.ts`), com a energia limitada abaixo de 0,78 para não gerar `+` nem `*`.
  - Apaga a célula inteira onde houver metal (`uPrism`), luz (`uSpectrum`), feixe, rótulo (`uLabelMask`) ou gráfico (`uTestRect`).
- Reutilizar `BACKDROP_VERTEX`, e exportar `NOISE` e `IRIDESCENCE` de `shaders.ts`. GLSL 1, sem `fwidth`.
- Entre os símbolos fica o preto exato da página, sem névoa nem degradê, para os anéis não voltarem.

### 4. Motor: `app/utils/prism-scene/engine.ts`
- `buildTerrain()`: cena própria, `WebGLRenderTarget` com um pixel por célula (`NearestFilter`) e um plano na cena principal, desenhado antes do prisma.
- Em `render`: enviar câmera, tempo e presença (`getTerrainPresence × lightAmount`) e desenhar o campo depois da máscara dos rótulos. Com presença 0, pular os dois passes.
- Incluir a cena nova em `compileShaders`, para não travar na primeira aparição.
- Redimensionar o alvo em `resizePrismTarget` e liberar tudo em `discard`.

### 5. Testes
- `tests/prism-scene-model.test.ts`: presença cheia na abertura, zero na porta e sem saltos; câmera sempre acima do relevo em todo o percurso.
- `tests/prism-scene-shader.test.ts`: uniforms, palavras reservadas, GLSL 1 e limite de energia dos novos shaders. O teste que proíbe a névoa continua valendo.

### 6. Calibração visual
Ajustar presença, altura, velocidade e tamanho dos símbolos por captura. O maior risco é os símbolos piscarem enquanto a câmera anda; se ocorrer, reduzir o detalhe distante e suavizar a troca entre ponto e traço.

## Verificação

1. `npm test`, `npm run typecheck` e `npm run build`.
2. `npm run dev` e navegador do Orca: capturar as 7 paradas em 1920×1080, 1366×768 e 390×844, e também o meio das transições.
3. Conferir texto legível, prisma e gráficos limpos, ausência de anéis, loading idêntico ao atual e página parada com "reduzir movimento".
4. Medir os quadros no Chrome, antes e depois, já que o Orca distorce essa medida. A cena não pode cair de nível de qualidade por causa do fundo.
5. Conferir `git diff --cached`, commitar só os arquivos desta tarefa e, em comando separado, fazer push na `main`, o que inicia a publicação automática.

## Ajustes da calibração

- As cristas ficam acesas e os vales quase vazios. Com luz uniforme, o chão lia como tecido hachurado, não como montanha.
- A cor do leque é aprofundada no relevo: espalhada em traços finos, a original lia como cinza.
- Em paisagem, o relevo cai à metade do brilho atrás do texto, à esquerda.
