# Instruções para agentes

## Commit e push na `main` após alterações

- Sempre que fizer alterações no projeto, conclua a implementação e as validações (testes e typecheck) e, em seguida, faça commit e push para a branch `main` do GitHub, sem pedir confirmação.
- Isso vale mesmo quando o pedido original mencionar apenas implementar, corrigir ou ajustar algo.
- Não faça commit nem push se as validações falharem; corrija antes ou informe o usuário.
- Use mensagens de commit claras, no padrão do histórico (`feat:`, `fix:`, `docs:` etc.).
- O push na `main` inicia a publicação automática; mencione isso ao relatar o que foi enviado.
- Se o usuário pedir explicitamente para não fazer commit ou push em uma tarefa, respeite o pedido.

## Idioma do código

- Nomes em inglês, seguindo o [naming-cheatsheet](https://github.com/allangrds/naming-cheatsheet-pt-BR): variáveis, funções, tipos, componentes, nomes de arquivos, classes CSS, atributos `data-*`, chaves de `useState`, uniforms do GLSL, rotas de `/api`, scripts npm, tabelas e colunas do banco e chaves de JSON gravado.
- Ficam em português do Brasil: comentários, textos de tela, mensagens de erro, cabeçalhos do CSV exportado, README, este arquivo e as mensagens de commit.
- As URLs das páginas também ficam em português (`/carteira`, `/estrategias`, `/entrar`, `/convite`, `/configuracoes`…), e por isso os arquivos de `app/pages/` mantêm esses nomes. O mesmo vale para as âncoras (`#conexao`, `#sinais`) e os parâmetros de página (`?novo=1`, `?google=erro`, `?codigo=`), porque links já enviados dependem deles. O código dentro das páginas segue em inglês.
- Estilo: camelCase em variáveis e funções, PascalCase em tipos e componentes, UPPER_SNAKE em constantes, snake_case no SQL, kebab-case em arquivos de utils e classes CSS.
- Regras do cheatsheet aplicadas aqui:
  - curto, intuitivo e descritivo: nada de `a`, `t`, `e`, `x` fora de lambdas de uma linha;
  - sem contrações: `database` (não `db`), `quantity` (não `qty`), `Percent` (não `Pct`), `bollinger` (não `bb`). Exceções: siglas do domínio (RSI, EMA, SMA, MACD, ATR, PnL), siglas técnicas (ID, URL, API, JSON, CSV, OAuth, UI), o sufixo de unidade `Ms` e os sufixos `_pkey`/`_idx` do Postgres;
  - sem contexto duplicado: dentro de `useMarket`, `symbol`, não `marketSymbol`;
  - o nome mostra o resultado: booleanos com `is`/`has`/`should`, na forma positiva (`isTradingEnabled`, `hasDemoCredentials`);
  - funções como prefixo? + ação + contexto: `get` (lê ou busca), `set`, `reset`, `add`/`remove` (coleção), `create`/`delete` (registro), `compose` (monta dado novo), `handle` (callbacks);
  - `min`/`max` e `prev`/`next` como prefixos; plural só para coleções e `xCount` para contagens;
  - tempo: `*Time`/`*_time` para epoch em milissegundos e `*At`/`*_at` para `timestamptz` e datas ISO.
- Glossário do domínio (pt → en): estratégia → strategy, experimento → experiment, ordem → order, execução → fill, posição → position, sinal → signal, configurações → settings, convite → invite, concessão (trava) → lease, instantâneo → snapshot, registro de auditoria → audit log, carteira → portfolio, mercado → market, cotação → ticker, moeda → coin, ativo → asset, caixa → cash, orçamento → budget, patrimônio → equity, resultado → pnl, taxa → fee (valor) ou feeRate (proporção), motivo → reason, origem → source, agendador → scheduler, trabalhador → worker, gráfico → chart. Papéis: administrador → admin, orientador → advisor, avaliador → reviewer.
