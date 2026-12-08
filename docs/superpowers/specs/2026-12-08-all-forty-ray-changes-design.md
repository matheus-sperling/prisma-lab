# Variação de 24 h nas 40 moedas do feixe com hierarquia

## Intenção e motivo
Na parada `#espectro` da landing, apenas as 6 maiores altas/quedas exibiam a seta e a porcentagem de 24 h ao lado da sigla; as outras 34 moedas mostravam só a sigla. O usuário quer ver a direção e a variação de 24 h em **todas as 40 moedas** diretamente no leque, preservando a hierarquia visual entre os 6 destaques e as 34 secundárias.

## Objetivos, não-objetivos e anti-objetivos
- **Objetivos:**
  - Exibir `SIGLA ↑ X,XX%` / `SIGLA ↓ X,XX%` em todas as 40 moedas sempre que houver cotação válida (`changePercent` finito).
  - Preservar a hierarquia visual: Top 6 (3 maiores altas + 3 maiores quedas) maiores (`13.5px`), em opacidade cheia (`1.0`) e cor viva; as outras 34 menores (`10.5px`), mais sutis em repouso (`opacityScale ~0.64–0.68`, cor de variação mais contida) e acendendo para brilho cheio no hover.
  - Manter todas as 40 âncoras 3D fixas sem colisão, com transição suave no mesmo ponto quando uma moeda entra ou sai do Top 6 (sem pulo lateral).
- **Não-objetivos:**
  - Não alterar o cartão flutuante de hover (`ray-card`), a lógica de histerese do Top 6 (`0,25` p.p.), a máscara O(1) de cápsulas nem o comportamento em telas estreitas (`<= 720px`, onde as etiquetas ficam ocultas).
- **Anti-objetivos:**
  - Não truncar moedas no fim da lista por estouro do buffer de instâncias de glifos.
  - Não escurecer rótulos fora do hover.
  - Não causar sobreposição ilegível em `1440×900` nem estragar a leitura do feixe ASCII.

## Restrições
- Nomes de código em inglês sem contrações (`AGENTS.md`); comentários e textos de tela em português.
- Zero import de `three` ou DOM em `app/utils/prism-scene/model.ts` e nas funções puras de `app/utils/prism-scene/ray-label-atlas.ts`.
- Mesma arquitetura WebGL instanciada (uma draw call de máscara + uma draw call de glifos), sem alterar shaders se não houver necessidade.

## Abordagens consideradas
1. **Abordagem A (Escolhida pelo usuário) — Hierarquia preservada com `%` nas 40 moedas:**
   - Top 6 em `13.5px` com opacidade e brilho cheios; outras 34 com `SIGLA ↑ X,XX%` em `10.5px` (~`84px` de cápsula), opacidade suave em repouso e cor de alta/queda mais contida, acendendo ao passar o mouse.
   - *Troca:* leitura imediata da variação das 40 moedas mantendo foco nas maiores oscilações do dia, menos recorte na textura ASCII e boa folga em `1280px`.
2. **Abordagem B — Todas as 40 no mesmo peso visual:**
   - Todas em `12.5px–13.5px` e brilho cheio, sem diferenciar Top 6.
   - *Troca:* leitura uniforme estilo ticker, mas perde o ponto focal das maiores variações, abre mais vãos na textura ASCII e aperta mais em `1280px`.
3. **Abordagem C — Hierarquia com `%` compacta nas 34 secundárias (1 casa decimal sem espaço):**
   - Top 6 com 2 casas (`ZEC ↓ 3,77%`) e 34 secundárias encurtadas (`BTC ↑1,2%`).
   - *Troca:* cápsulas ainda menores, porém mistura precisão de 1 e 2 casas decimais na mesma cena.

## Decisões fechadas
- **Abordagem:** A (hierarquia preservada com `SIGLA ↑ X,XX%` nas 40 moedas).
- **Formato:** mesmo formato `pt-BR` de 2 casas decimais (`↑ 7,19%` / `↓ 3,77%`) para `featured` e `secondary`; se `changePercent` for `null` ou não finito, exibe apenas a sigla.
- **Buffer de glifos:** elevar `MAX_LABEL_GLYPH_INSTANCES` de `400` para `600` em `app/utils/prism-scene/ray-label-atlas.ts` (40 moedas completas somam ~440–470 caracteres).
- **Transição no lugar (`engine.ts`):** como todas as 40 moedas com dado já exibem a variação, a transição `featuredBlend` (0 ↔ 1) interpola suavemente tamanho de fonte (`10.5px ↔ 13.5px`), altura e padding da cápsula, opacidade, destaque, filamento e cor sem salto lateral (`assetCenterShift` deixa de ser necessário).

## O que fica a cargo da implementação
- Calibrar os valores exatos de tinta secundária para `up`/`down` e `opacityScale` em `ray-label-atlas.ts` durante a inspeção visual no navegador em `1440×900` e `1280×800` (incluindo hover e verificação de espaçamento com `MARSCOIN`).
- Atualizar testes unitários (`tests/ray-label-atlas.test.ts` e, se pertinente, cobertura de orçamento de glifos para todas as 40 moedas de `PORTFOLIO`).
