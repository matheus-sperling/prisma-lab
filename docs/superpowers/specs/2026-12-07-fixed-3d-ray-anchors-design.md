# Âncoras 3D fixas para as 40 moedas no feixe

## Intenção e motivo
Na implementação anterior, o posicionamento das 40 moedas rodava em 2D a cada quadro (recalculando colunas e colisões na tela) e trocava o Top 6 a cada `0,01%` da Binance. Qualquer rolagem, movimento do mouse, balanço suave do prisma ou variação mínima de cotação fazia moedas pularem de coluna, empurrarem vizinhas e entrarem/saírem bruscamente.

## Decisão aprovada
- **Âncora 3D permanente por raio:** cada uma das 40 moedas recebe uma única `worldDistance` fixa ao longo do seu raio (`fan.position + ray.direction * worldDistance`), calculada uma única vez na inicialização a partir da câmera canônica da parada `#espectro` (`CAMERA_KEYFRAMES[3]`, `REFERENCE_ASPECT = 16 / 10`).
- **Por que não congelar em 2D:** congelar coordenadas 2D de tela descola os textos dos raios durante a rolagem e o giro do prisma; ancorar em 3D faz todas as moedas se moverem rigidamente coladas aos raios em paralaxe real, entrando e saindo suavemente pelas bordas da tela sem nunca se re-empacotar.
- **Histerese e transição no mesmo lugar nos 6 destaques:** quando uma moeda entra ou sai do Top 6 (3 maiores altas e 3 maiores quedas), ela permanece no mesmo ponto 3D. Uma histerese de `0,25` ponto percentual evita alternância nervosa por oscilações de `0,01%`, e o peso visual/variação `%` faz transição suave no próprio lugar.
- **Sem escurecer no hover:** mantido intacto.
