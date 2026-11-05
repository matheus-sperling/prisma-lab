# Prisma Lab · TCC Projeto

Laboratório em Nuxt para estudar estratégias por indicadores nas 40 criptomoedas da seleção final da pesquisa. Inclui gráfico Binance Spot em tempo real, regras E/OU, backtests, múltiplos experimentos Binance Spot Demo e acesso de leitura para avaliadores.

## Desenvolvimento

Requer Node.js 24 e um banco PostgreSQL Neon. As credenciais são fornecidas por variáveis de ambiente; não são versionadas.

```powershell
npm ci
npm run setup:local
# Preencha DATABASE_URL em .env.local ou execute vercel env pull .env.local
npm run db:migrate
npm run dev
```

`setup:local` gera os segredos de sessão/agendamento e a senha inicial do administrador em `.local/acesso-admin.txt`. Esse arquivo, `.env.local` e a vinculação `.vercel/` são ignorados pelo Git. Execute o setup após puxar as variáveis se elas ainda não incluírem o acesso do administrador.

## Nome e foto do Google

Em **Configurações → Seu perfil → Conectar Google**, o administrador pode importar o nome e a foto da sua Conta do Google. O perfil é salvo no Neon e carregado nos próximos acessos com usuário e senha. O botão **Atualizar com Google** importa alterações posteriores; **Desconectar perfil** remove os dados importados.

Para ativar a conexão:

1. No [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure a tela de consentimento e crie um cliente OAuth do tipo **Aplicativo da Web**. Se o aplicativo estiver em teste, adicione sua conta como usuário de teste.
2. Cadastre o URI de redirecionamento `http://127.0.0.1:3000/api/auth/google` para desenvolvimento e `https://SEU-DOMINIO/api/auth/google` para produção. O protocolo, domínio, porta e caminho devem coincidir exatamente.
3. Configure `NUXT_OAUTH_GOOGLE_CLIENT_ID`, `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` e `NUXT_OAUTH_GOOGLE_REDIRECT_URL` em `.env.local` e, para produção, nas variáveis de ambiente da Vercel. O Client Secret fica somente no servidor.
4. Execute `npm run db:migrate` para criar a tabela de perfis e reinicie o servidor ou faça um novo deploy.
5. Entre como administrador e clique em **Conectar Google** em Configurações.

A integração solicita apenas `openid`, `email` e `profile`. Não salva tokens de acesso do Google. A conexão exige uma sessão administrativa válida e não cria uma nova forma de entrar no laboratório. Se a conta não tiver foto ou a imagem não carregar, o avatar exibe a inicial do nome.

## Validação

```powershell
npm test
npm run typecheck
npm run build
# Com o servidor local rodando e .local/acesso-admin.txt disponível:
node scripts/smoke.mjs
# Executa um backtest com dados reais públicos e verifica exportações:
node scripts/verify-backtest.mjs
```

Os testes unitários verificam indicadores, causalidade, custos, carteira, precisão decimal e isolamento das posições. A verificação de API valida autenticação, permissões de avaliadores, dados reais da Binance e convites.

## Deploy pela integração GitHub → Vercel

O repositório `matheus-sperling/tcc-projeto` está vinculado ao projeto Vercel `tcc-projeto`, no workspace `matheus-sperlings-projects`. A branch de produção é `main`. Pushes nessa branch geram builds pela integração Git. O framework é Nuxt, Node.js 24 e região `gru1`.

O banco `tcc-projeto-db` foi provisionado no plano Neon Free pela integração da Vercel. Antes de publicar em outro banco/ambiente, execute `scripts/migrate.ts` com a respectiva DATABASE_URL. A migration é transacional, não destrutiva e adiciona os quatro modelos iniciais somente quando ainda não há estratégias.

Variáveis necessárias:

| Variável | Finalidade |
| --- | --- |
| `DATABASE_URL` | Conexão Neon, provisionada pela integração. |
| `NUXT_APP_SECRET` | Segredo aleatório de pelo menos 32 caracteres para sessões. |
| `ADMIN_LOGIN` | Nome do administrador. |
| `ADMIN_PASSWORD_HASH` | Hash `scrypt1:salt:hex`, gerado pelo setup. |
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

O administrador pode copiar os valores em **Configurações → Agendamento gratuito**. A rota responde HTTP 202 e registra o trabalho no ciclo da função com `waitUntil`. Leases e journals no Neon permitem retomar lotes interrompidos. Configure o agendador somente para produção. O cron nativo da Vercel Hobby é limitado à execução diária.

## Controles e metodologia

- Carteira fixa conforme a aba **Seleção final**, com origem em `shared/data/portfolio.ts`.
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

Vercel Hobby, Neon Free e cron-job.org foram escolhidos para evitar assinaturas. O Neon Free pode suspender o compute ao atingir a cota mensal. Cache de mercado expira em sete dias; sinais HOLD e logs operacionais em 30 dias. Operações e resultados dos testes são preservados. Novos backtests são bloqueados a partir de 800 MB para manter margem de armazenamento. O aplicativo não promove upgrades automaticamente.

Exporte os dados e os resultados usados no TCC. Após expirar o cache, a exportação consulta novamente os candles e verifica o hash original.
