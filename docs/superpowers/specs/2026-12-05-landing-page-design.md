# Landing page pública — "Feixe e prisma"

## Intenção
Vitrine pública do Prisma Lab e porta de entrada do laboratório. Conta o que é a pesquisa e quem a fez. Experimentos e resultados ficam só dentro do lab (o detalhe está no texto do TCC): a landing não mostra nenhum número de resultado.

## Decisões do usuário
- Landing em `/`; o painel foi para `/painel`.
- three.js carregado só na landing (import dinâmico) + GSAP ScrollTrigger.
- Direção visual A, escolhida nos mockups: luz branca (o mercado) entra num prisma de vidro (as regras) e sai em espectro (os sinais). A rolagem leva a câmera pelo feixe, para dentro do prisma e pelos raios, um por moeda.
- Autoria (autor, orientador, título, curso, instituição, ano) com valores provisórios `[PREENCHER: …]` em `app/utils/landing-content.ts`.
- **O fim da landing é a tela de login atual**, que não deve ser substituída. Na última parada, a câmera mergulha na parede de candles atrás do prisma, a cena esmaece, e o `AccessScreen` de sempre (tecido de candles, cartão, "Continuar com Google") assume. O `/entrar` continua igual.

## Paradas
`abertura` (letreiro em pontos + texto) · `luz` · `prisma` · `espectro` · `teste` · `autoria` · `porta` (login).

## Como foi feito
- `app/utils/prism-scene/model.ts`: matemática pura e testada (caminho da câmera, leque dos raios, cores, atlas, níveis de qualidade).
- `app/utils/prism-scene/engine.ts`: única peça que importa o three. Vidro com transmission e dispersion (tier baixo sem refração). Pausa com a aba oculta e quando a porta cobre a cena. Descarte completo.
- `PrismSceneCanvas.client.vue`: detecta WebGL2 e importa a cena dinamicamente. `PrismFallback.vue`: prisma em CSS para SSR, sem JS ou sem WebGL.
- `AccessScreen` ganhou `isEmbedded`: título em h2 e entrada animada só quando o cartão aparece.
- Reduzir movimento: só nesta cena, troca o voo por saltos entre as paradas.
- Correção no plugin da coreografia: a entrada do shell só é consumida por uma página com `#content` (quem vem da landing ainda vê o shell entrar).
