-- Estrutura completa do laboratório. Cada comando pode ser repetido sem efeito colateral.
CREATE TABLE IF NOT EXISTS estrategias (
  id uuid PRIMARY KEY,
  nome text NOT NULL,
  descricao text NOT NULL,
  versao_atual integer NOT NULL DEFAULT 1,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS versoes_estrategia (
  id uuid PRIMARY KEY,
  id_estrategia uuid NOT NULL REFERENCES estrategias(id),
  versao integer NOT NULL,
  definicao jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS versoes_estrategia_unica ON versoes_estrategia (id_estrategia, versao);
CREATE TABLE IF NOT EXISTS experimentos (
  id uuid PRIMARY KEY,
  nome text NOT NULL,
  id_versao_estrategia uuid NOT NULL REFERENCES versoes_estrategia(id),
  orcamento numeric(38,18) NOT NULL CONSTRAINT experimentos_orcamento_positivo CHECK (orcamento > 0),
  status text NOT NULL DEFAULT 'ativo' CONSTRAINT experimentos_status_valido CHECK (status IN ('ativo','pausado','encerrando','encerrado','bloqueado')),
  motivo text,
  intervencoes_manuais integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  processado_em timestamptz,
  encerrado_em timestamptz
);
CREATE TABLE IF NOT EXISTS posicoes (
  id_experimento uuid NOT NULL REFERENCES experimentos(id),
  simbolo text NOT NULL,
  caixa_inicial numeric(38,18) NOT NULL DEFAULT 0,
  caixa numeric(38,18) NOT NULL DEFAULT 0 CONSTRAINT posicoes_caixa_nao_negativo CHECK (caixa >= 0),
  quantidade numeric(38,18) NOT NULL DEFAULT 0 CONSTRAINT posicoes_quantidade_nao_negativa CHECK (quantidade >= 0),
  custo_base numeric(38,18) NOT NULL DEFAULT 0,
  resultado_realizado numeric(38,18) NOT NULL DEFAULT 0,
  preco_marcacao numeric(38,18) NOT NULL DEFAULT 0,
  ultimo_candle_em bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (id_experimento, simbolo)
);
CREATE TABLE IF NOT EXISTS ordens (
  id uuid PRIMARY KEY,
  id_experimento uuid NOT NULL REFERENCES experimentos(id),
  simbolo text NOT NULL,
  lado text NOT NULL CONSTRAINT ordens_lado_valido CHECK (lado IN ('BUY','SELL')),
  id_ordem_cliente text NOT NULL UNIQUE,
  chave_deduplicacao text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'CRIADA',
  quantidade numeric(38,18) NOT NULL DEFAULT 0,
  valor_cotacao numeric(38,18) NOT NULL DEFAULT 0,
  quantidade_executada numeric(38,18) NOT NULL DEFAULT 0,
  valor_executado numeric(38,18) NOT NULL DEFAULT 0,
  id_ordem_binance text,
  motivo text NOT NULL,
  origem text NOT NULL DEFAULT 'ESTRATEGIA',
  ultimo_erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ordens_status_idx ON ordens (status);
CREATE INDEX IF NOT EXISTS ordens_experimento_idx ON ordens (id_experimento, criado_em DESC);
CREATE TABLE IF NOT EXISTS execucoes (
  id text PRIMARY KEY,
  id_ordem uuid NOT NULL REFERENCES ordens(id),
  simbolo text NOT NULL,
  lado text NOT NULL CONSTRAINT execucoes_lado_valido CHECK (lado IN ('BUY','SELL')),
  tempo bigint NOT NULL,
  preco numeric(38,18) NOT NULL DEFAULT 0,
  quantidade numeric(38,18) NOT NULL DEFAULT 0,
  valor numeric(38,18) NOT NULL DEFAULT 0,
  comissao numeric(38,18) NOT NULL DEFAULT 0,
  ativo_comissao text NOT NULL,
  resultado numeric(38,18),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS execucoes_tempo_idx ON execucoes (tempo DESC);
CREATE TABLE IF NOT EXISTS sinais (
  id uuid PRIMARY KEY,
  id_experimento uuid NOT NULL REFERENCES experimentos(id),
  simbolo text NOT NULL,
  candle_em bigint NOT NULL,
  decisao text NOT NULL,
  motivo text NOT NULL,
  valores jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sinais_candle_unico ON sinais (id_experimento, simbolo, candle_em);
CREATE INDEX IF NOT EXISTS sinais_criado_idx ON sinais (criado_em DESC);
CREATE TABLE IF NOT EXISTS backtests (
  id uuid PRIMARY KEY,
  id_versao_estrategia uuid NOT NULL REFERENCES versoes_estrategia(id),
  definicao jsonb NOT NULL,
  opcoes jsonb NOT NULL,
  status text NOT NULL DEFAULT 'na_fila',
  progresso integer NOT NULL DEFAULT 0,
  resultado jsonb,
  erro text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  concluido_em timestamptz
);
CREATE TABLE IF NOT EXISTS cache_mercado (
  chave text PRIMARY KEY,
  simbolo text NOT NULL,
  candles jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cache_mercado_criado_idx ON cache_mercado (criado_em);
CREATE TABLE IF NOT EXISTS instantaneos (
  id_experimento uuid NOT NULL REFERENCES experimentos(id),
  tempo bigint NOT NULL,
  patrimonio numeric(38,18) NOT NULL DEFAULT 0,
  caixa numeric(38,18) NOT NULL DEFAULT 0,
  resultado_realizado numeric(38,18) NOT NULL DEFAULT 0,
  PRIMARY KEY (id_experimento, tempo)
);
CREATE TABLE IF NOT EXISTS configuracoes (
  id text PRIMARY KEY,
  envio_habilitado boolean NOT NULL DEFAULT false,
  impressao_conta text,
  trabalhador_em timestamptz,
  erro_trabalhador text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO configuracoes (id) VALUES ('principal') ON CONFLICT DO NOTHING;
-- O nome do convidado vem da Conta do Google quando o convite é usado.
CREATE TABLE IF NOT EXISTS convites (
  id uuid PRIMARY KEY,
  nome text,
  email text,
  papel text NOT NULL DEFAULT 'avaliador' CONSTRAINT convites_papel_valido CHECK (papel IN ('orientador','avaliador')),
  sujeito_google text,
  hash_codigo text NOT NULL UNIQUE,
  expira_em timestamptz NOT NULL,
  resgatado_em timestamptz,
  revogado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS convites_sujeito_google_idx ON convites (sujeito_google) WHERE sujeito_google IS NOT NULL;
CREATE TABLE IF NOT EXISTS concessoes (
  chave text PRIMARY KEY,
  dono uuid NOT NULL,
  expira_em timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS perfis_usuario (
  id text PRIMARY KEY,
  sujeito_google text NOT NULL,
  nome text NOT NULL,
  email text NOT NULL,
  url_avatar text,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS registro_auditoria (
  id uuid PRIMARY KEY,
  nivel text NOT NULL,
  tipo text NOT NULL,
  mensagem text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
