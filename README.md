# Prisma Lab

Laboratório em Nuxt para estudar estratégias por indicadores nas 40 criptomoedas da seleção final da pesquisa. Inclui gráfico Binance Spot em tempo real, regras E/OU, backtests, múltiplos experimentos Binance Spot Demo, acesso completo para orientadores e acesso de leitura para avaliadores.

## Desenvolvimento

Requer Node.js 24 e um banco PostgreSQL Neon. As credenciais são fornecidas por variáveis de ambiente; não são versionadas.

```powershell
npm ci
npm run setup:local
# Configure DATABASE_URL e o acesso Google em .env.local
npm run db:migrate
npm run dev
```

`setup:local` gera os segredos de sessão e agendamento em `.env.local`. As credenciais e a vinculação `.vercel/` ficam fora do Git.

## Acesso com Google

1. No [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure a tela de consentimento e crie um cliente OAuth do tipo **Aplicativo da Web**. Se o aplicativo estiver em teste, adicione as contas autorizadas como usuários de teste.
2. Cadastre o URI de redirecionamento `http://127.0.0.1:3000/api/auth/google` para desenvolvimento e `https://SEU-DOMINIO/api/auth/google` para produção. O protocolo, domínio, porta e caminho devem coincidir exatamente.
3. Configure `NUXT_OAUTH_GOOGLE_CLIENT_ID`, `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` e `NUXT_OAUTH_GOOGLE_REDIRECT_URL` em `.env.local` e, para produção, nas variáveis de ambiente da Vercel. O Client Secret fica somente no servidor.
4. Em um ambiente novo, defina `ADMIN_GOOGLE_EMAIL` com o e-mail Gmail ou Google Workspace do administrador. Em um ambiente com perfil já conectado, o primeiro acesso aproveita o vínculo existente usando o `ADMIN_PASSWORD_HASH` configurado. Após essa entrada, o vínculo fica salvo pelo identificador da Conta do Google.
5. Execute `npm run db:migrate` no banco do ambiente antes de disponibilizar a nova versão. Abra a página de entrada e use **Continuar com Google**.

A integração solicita `openid`, `email` e `profile`. A sessão usa o identificador da conta e exibe o nome e a foto retornados pelo Google.

Em **Configurações → Orientadores e avaliadores**, preencha o e-mail da Conta do Google, o tipo de acesso e a validade. Copie o link gerado e envie-o ao e-mail informado. O convidado ativa o acesso pelo link (completo para orientadores, de leitura para avaliadores) e depois pode entrar diretamente com a mesma conta até a expiração ou revogação. O nome e a foto exibidos vêm da própria Conta do Google. Convites anteriores ainda pendentes podem ser ativados por uma Conta do Google. Avaliadores que já usaram um convite antes dessa mudança precisam receber um novo link.

## Validação

```powershell
npm test
npm run typecheck
npm run build
# Com o servidor local rodando e TEST_ADMIN_COOKIE definido:
node scripts/smoke-test.mjs
# Executa um backtest com dados reais públicos e verifica exportações:
node scripts/verify-backtest.mjs
```

Os testes unitários verificam as regras do laboratório, a autenticação e a união do histórico com os candles ao vivo. Para rodar os scripts locais, forneça em `TEST_ADMIN_COOKIE` o cabeçalho `Cookie` de uma sessão administrativa aberta com Google. O smoke test também verifica o acesso completo do orientador quando `TEST_ADVISOR_COOKIE` recebe o cabeçalho de uma sessão de orientação, e o acesso de leitura do avaliador quando `TEST_VIEWER_COOKIE` recebe o de uma sessão de avaliação.

## Deploy pela integração GitHub → Vercel

O repositório `matheus-sperling/prisma-lab` está vinculado ao projeto Vercel `tcc-projeto`, no workspace `matheus-sperlings-projects`. A branch de produção é `main`. Pushes nessa branch geram builds pela integração Git. O framework é Nuxt, Node.js 24 e região `gru1`.

O banco `prisma-lab` foi provisionado no plano Neon Free pela integração da Vercel. Antes de publicar uma versão com alterações de banco, execute `npm run db:migrate` (`scripts/migrate.ts`) com a `DATABASE_URL` do ambiente. A migração é transacional: cria a estrutura, converte as tabelas da versão anterior quando existirem e adiciona os quatro modelos iniciais somente quando ainda não há estratégias. Use `npm run db:migrate -- --dry-run` para ensaiar: o comando roda tudo, mostra a contagem de linhas de cada tabela e desfaz.

Variáveis necessárias:

| Variável | Finalidade |
| --- | --- |
| `DATABASE_URL` | Conexão Neon, provisionada pela integração. |
| `NUXT_APP_SECRET` | Segredo aleatório de pelo menos 32 caracteres para sessões. |
| `ADMIN_GOOGLE_EMAIL` | Gmail ou Google Workspace autorizado para o primeiro acesso administrativo em um ambiente novo. |
| `NUXT_OAUTH_GOOGLE_CLIENT_ID` | Identificador do aplicativo Web no Google Auth Platform. |
| `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` | Segredo do cliente OAuth. |
| `NUXT_OAUTH_GOOGLE_REDIRECT_URL` | Endereço de retorno autorizado no Google. |
| `CRON_SECRET` | Segredo usado no cabeçalho do agendador. |
| `BINANCE_DEMO_API_KEY` | Chave da conta **Spot Demo**. |
| `BINANCE_DEMO_API_SECRET` | Segredo dessa chave demo. |
| `ALLOW_DEMO_TRADING` | `true` para permitir envio demo; padrão `false`. |

Após adicionar as chaves demo e fazer novo deploy, valide a conexão em **Configurações**, habilite o controle geral e crie os experimentos com orçamento. Previews sempre bloqueiam novos envios de ordens. O destino das operações é fixo em `https://demo-api.binance.com/api/v3`; não há configuração de operações com saldo real.

## Agendamento sem custo

Crie uma tarefa no cron-job.org:

- URL: a URL de produção seguida de `/api/cron`.
- Método: `POST`.
- Cron: `1,16,31,46 * * * *`, fuso UTC.
- Cabeçalho: `Authorization: Bearer <CRON_SECRET>`.

O administrador ou o orientador pode copiar os valores em **Configurações → Agendamento gratuito**. A rota responde HTTP 202 e registra o trabalho no ciclo da função com `waitUntil`. Concessões e registros no Neon permitem retomar lotes interrompidos. Configure o agendador somente para produção. O cron nativo da Vercel Hobby é limitado à execução diária.

## Controles e metodologia

- Carteira fixa conforme a aba **Seleção final**, com origem em `shared/dados/carteira.ts`.
- Os ícones locais da carteira vêm do [catálogo de ativos da Binance](https://www.binance.com/en/markets/overview) e a marca de entrada segue as [diretrizes do Google](https://developers.google.com/identity/branding-guidelines).
- Backtests começam após a seleção (03/10/2026), duram até 180 dias e registram hash dos dados.
- Cada estratégia tem versões imutáveis; cada experimento fixa uma versão.
- Cada experimento demo possui 40 reservas iguais de capital e posições separadas.
- Ordens incertas não são reenviadas automaticamente. Execuções são contabilizadas por negócio e consultadas pelo identificador de ordem.
- Pausar entradas mantém saídas pelas regras. O controle geral suspende todos os novos envios.
- Ordens manuais contam como intervenções na pesquisa. Taxas em um terceiro ativo geram revisão para preservar a atribuição dos custos.
- A cotação é transmitida diretamente ao navegador por WebSocket, sem gravar ticks no Neon.
- Resultados usam posições confirmadas e cotações do mercado; o painel informa a origem Spot e a execução Demo.
- O gráfico possui EMA 9/21 e RSI 14 como estudos de visualização. As regras de cada experimento são as versões salvas na página Estratégias.

## Cotas gratuitas

Vercel Hobby, Neon Free e cron-job.org foram escolhidos para evitar assinaturas. O Neon Free pode suspender o compute ao atingir a cota mensal. Cache de mercado expira em sete dias; sinais MANTER e registros operacionais em 30 dias. Operações e resultados dos testes são preservados. Novos backtests são bloqueados a partir de 800 MB para manter margem de armazenamento. O aplicativo não promove upgrades automaticamente.

Como o cache de candles expira, guarde os arquivos dos backtests citados no trabalho. Na página **Backtests**, **Operações CSV** e **Resultado JSON** baixam o resultado, e **Exportar dados de entrada** baixa os candles usados. Se o cache já tiver expirado, esses candles são buscados de novo na Binance e o arquivo indica se o hash confere com o registrado no backtest.
