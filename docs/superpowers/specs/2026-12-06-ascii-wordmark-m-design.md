# Novo desenho do M no letreiro ASCII

## Intenção e por quê
Substituir o `M` atual do letreiro `PRISMA / LAB` ([ascii-wordmark-renderer.ts](file:///D:/Desktop/prisma-lab/app/utils/ascii-wordmark-renderer.ts)), cuja terceira perna central (`rebuildLegsOfM` + `snapLegToColumns`) cria um bloco largo no meio que afunila num cabo vertical pendurado até a base — visualmente estranho e desproporcional.

## Objetivos, não-objetivos e anti-objetivos
- **Objetivo:** renderizar um `M` maiúsculo clássico e simétrico, com duas hastes verticais retas e um `V` diagonal contínuo que encosta na linha de base, legível na grade ASCII em qualquer largura de tela.
- **Não-objetivos:** alterar as outras letras (`P, R, I, S, A, L, B`), o algoritmo de grade/ondas/cromo/sopro do cursor, ou o fallback estático em [ascii-wordmark.ts](file:///D:/Desktop/prisma-lab/app/utils/ascii-wordmark.ts) (que já não tem terceira perna).
- **Anti-objetivos:** qualquer haste vertical pendurada abaixo do `V`, degrau abrupto na largura do miolo, ou vãos internos fechados virando bloco maciço.

## Restrições
- Manter exatamente a mesma caixa horizontal (`outerLeft..outerRight`), altura (`capTop..baseline`) e peso visual das demais letras em Geist Mono 800.
- Seguir as convenções de nomenclatura e validação de [AGENTS.md](file:///D:/Desktop/prisma-lab/AGENTS.md) (código em inglês, comentários/testes em pt-BR, testes e typecheck verdes antes de commit/push na `main`).

## Abordagens consideradas
1. **A · Geist Mono natural:** remover `rebuildLegsOfM` e `snapLegToColumns` e usar o glifo puro da fonte. Mais simples, mas o `V` da Geist Mono 800 é pesado e fecha os vãos superiores na grade de ~12 colunas.
2. **B · V clássico geométrico até a base (escolhida):** redesenhar só o `M` na máscara de alta resolução com duas hastes verticais retas e um `V` diagonal simétrico de espessura uniforme descendo até a base, com vãos triangulares abertos. Escolhida por dar a silhueta mais limpa e arquitetural sem nenhuma perna pendurada.
3. **C · V suspenso geométrico:** mesma construção da B com o vértice do `V` parando em ~72% da altura. Mais fiel à base aberta da Geist Mono, mas sem o apoio central na linha de base.

## Decisões definidas
- **Formato escolhido:** opção B (duas hastes verticais iguais + `V` diagonal simétrico encostando na base, sem haste central vertical).
- **Remoção do código antigo:** apagar `rebuildLegsOfM`, `snapLegToColumns`, `LegBox`, `middleLegOfM` e `M_LEG_GAP_RATIO` (e os testes obsoletos de `snapLegToColumns`).
- **Integração com o pipeline:** desenhar o novo `M` na `highResolutionCanvas` dentro de `composeWordmarkField`, antes de gerar `inkIntegral`, `alpha` reduzido e `bevelX`/`bevelY`, para que cobertura, chanfro, reflexo líquido e sopro do mouse funcionem naturalmente sem casos especiais em `buildGrid`.

## Fica a cargo da implementação
- Extrair o cálculo da geometria do `M` (`composeClassicMShape` ou equivalente) como função pura testável em [ascii-wordmark-renderer.ts](file:///D:/Desktop/prisma-lab/app/utils/ascii-wordmark-renderer.ts), com testes unitários em [ascii-wordmark.test.ts](file:///D:/Desktop/prisma-lab/tests/ascii-wordmark.test.ts) cobrindo simetria, espessura uniforme das diagonais, encosto na base e vãos abertos.
- Ajustar a folga fina de espessura/ápice caso a renderização real na landing peça calibração milimétrica em telas desktop e estreitas.
