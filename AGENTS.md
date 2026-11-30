# Instruções para agentes

## Commit e push na `main` após alterações

- Sempre que fizer alterações no projeto, conclua a implementação e as validações (testes e typecheck) e, em seguida, faça commit e push para a branch `main` do GitHub, sem pedir confirmação.
- Isso vale mesmo quando o pedido original mencionar apenas implementar, corrigir ou ajustar algo.
- Não faça commit nem push se as validações falharem; corrija antes ou informe o usuário.
- Use mensagens de commit claras, no padrão do histórico (`feat:`, `fix:`, `docs:` etc.).
- O push na `main` inicia a publicação automática; mencione isso ao relatar o que foi enviado.
- Se o usuário pedir explicitamente para não fazer commit ou push em uma tarefa, respeite o pedido.

## Idioma do código

- Todo o código é escrito em português do Brasil: variáveis, funções, tipos, componentes, nomes de arquivos, classes CSS, tabelas e colunas do banco, chaves de JSON gravado e comentários.
- Identificadores sem acento (`estrategia`, `posicao`, `preco`); comentários e textos de tela com acentuação normal.
- Mantenha o estilo de nome: camelCase em variáveis e funções, PascalCase em tipos e componentes, UPPER_SNAKE em constantes, snake_case no SQL.
- Ficam em inglês só os nomes que não podem mudar sem quebrar algo:
  - APIs de Vue, Nuxt e bibliotecas, e as convenções de arquivo do Nuxt (`app.vue`, `error.vue`, `layouts/default.vue`, sufixos `.get.ts`, `.client.vue`, `.global.ts`, prefixo `use…` dos composables);
  - campos e valores dos protocolos da Binance e do Google (`BUY`/`SELL`, `NEW`/`FILLED`, intervalos `1h`/`4h`/`1d`);
  - nomes de variáveis de ambiente, palavras reservadas e funções nativas do GLSL, propriedades CSS;
  - objetos de opção no formato de itens do Nuxt UI (`{ label, value, icon }`), que seguem direto para os componentes da biblioteca;
  - URLs cadastradas fora do repositório: `/api/auth/google` e `/api/cron`;
  - jargão de mercado que a interface já usa em inglês (backtest, candle, drawdown, slippage) e siglas de indicadores (RSI, EMA, SMA, MACD, ATR).
- Glossário: strategy → estrategia, experiment → experimento, order → ordem, fill → execucao, position → posicao, signal → sinal, settings → configuracoes, invite → convite, lease → concessao, snapshot → instantaneo, audit log → registro_auditoria, market → mercado, symbol → simbolo, quantity → quantidade, price → preco, fee → taxa, cash → caixa, budget → orcamento, equity → patrimonio, pnl → resultado, side → lado, reason → motivo, role → papel (administrador, orientador, avaliador), worker → trabalhador, scheduler → agendador, chart → grafico, panel → painel.
