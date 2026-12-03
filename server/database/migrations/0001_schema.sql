-- Estrutura completa do laboratório. Cada comando pode ser repetido sem efeito colateral.
CREATE TABLE IF NOT EXISTS strategies (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  current_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS strategy_versions (
  id uuid PRIMARY KEY,
  strategy_id uuid NOT NULL REFERENCES strategies(id),
  version integer NOT NULL,
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS strategy_versions_unique ON strategy_versions (strategy_id, version);
CREATE TABLE IF NOT EXISTS experiments (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  strategy_version_id uuid NOT NULL REFERENCES strategy_versions(id),
  budget numeric(38,18) NOT NULL CONSTRAINT experiments_budget_positive CHECK (budget > 0),
  status text NOT NULL DEFAULT 'active' CONSTRAINT experiments_status_valid CHECK (status IN ('active','paused','closing','closed','blocked')),
  reason text,
  manual_intervention_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_processed_at timestamptz,
  closed_at timestamptz
);
CREATE TABLE IF NOT EXISTS positions (
  experiment_id uuid NOT NULL REFERENCES experiments(id),
  symbol text NOT NULL,
  initial_cash numeric(38,18) NOT NULL DEFAULT 0,
  cash numeric(38,18) NOT NULL DEFAULT 0 CONSTRAINT positions_cash_non_negative CHECK (cash >= 0),
  quantity numeric(38,18) NOT NULL DEFAULT 0 CONSTRAINT positions_quantity_non_negative CHECK (quantity >= 0),
  cost_basis numeric(38,18) NOT NULL DEFAULT 0,
  realized_pnl numeric(38,18) NOT NULL DEFAULT 0,
  mark_price numeric(38,18) NOT NULL DEFAULT 0,
  last_candle_time bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (experiment_id, symbol)
);
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY,
  experiment_id uuid NOT NULL REFERENCES experiments(id),
  symbol text NOT NULL,
  side text NOT NULL CONSTRAINT orders_side_valid CHECK (side IN ('BUY','SELL')),
  client_order_id text NOT NULL UNIQUE,
  deduplication_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'CREATED',
  quantity numeric(38,18) NOT NULL DEFAULT 0,
  quote_amount numeric(38,18) NOT NULL DEFAULT 0,
  executed_quantity numeric(38,18) NOT NULL DEFAULT 0,
  executed_quote_amount numeric(38,18) NOT NULL DEFAULT 0,
  binance_order_id text,
  reason text NOT NULL,
  source text NOT NULL DEFAULT 'STRATEGY',
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);
CREATE INDEX IF NOT EXISTS orders_experiment_idx ON orders (experiment_id, created_at DESC);
CREATE TABLE IF NOT EXISTS fills (
  id text PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id),
  symbol text NOT NULL,
  side text NOT NULL CONSTRAINT fills_side_valid CHECK (side IN ('BUY','SELL')),
  time bigint NOT NULL,
  price numeric(38,18) NOT NULL DEFAULT 0,
  quantity numeric(38,18) NOT NULL DEFAULT 0,
  quote_amount numeric(38,18) NOT NULL DEFAULT 0,
  commission numeric(38,18) NOT NULL DEFAULT 0,
  commission_asset text NOT NULL,
  pnl numeric(38,18),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fills_time_idx ON fills (time DESC);
CREATE TABLE IF NOT EXISTS signals (
  id uuid PRIMARY KEY,
  experiment_id uuid NOT NULL REFERENCES experiments(id),
  symbol text NOT NULL,
  candle_time bigint NOT NULL,
  decision text NOT NULL,
  reason text NOT NULL,
  values jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS signals_candle_unique ON signals (experiment_id, symbol, candle_time);
CREATE INDEX IF NOT EXISTS signals_created_idx ON signals (created_at DESC);
CREATE TABLE IF NOT EXISTS backtests (
  id uuid PRIMARY KEY,
  strategy_version_id uuid NOT NULL REFERENCES strategy_versions(id),
  definition jsonb NOT NULL,
  options jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  progress integer NOT NULL DEFAULT 0,
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE TABLE IF NOT EXISTS market_cache (
  key text PRIMARY KEY,
  symbol text NOT NULL,
  candles jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_cache_created_idx ON market_cache (created_at);
CREATE TABLE IF NOT EXISTS snapshots (
  experiment_id uuid NOT NULL REFERENCES experiments(id),
  time bigint NOT NULL,
  equity numeric(38,18) NOT NULL DEFAULT 0,
  cash numeric(38,18) NOT NULL DEFAULT 0,
  realized_pnl numeric(38,18) NOT NULL DEFAULT 0,
  PRIMARY KEY (experiment_id, time)
);
CREATE TABLE IF NOT EXISTS settings (
  id text PRIMARY KEY,
  is_trading_enabled boolean NOT NULL DEFAULT false,
  account_fingerprint text,
  last_worker_at timestamptz,
  last_worker_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO settings (id) VALUES ('main') ON CONFLICT DO NOTHING;
-- O nome do convidado vem da Conta do Google quando o convite é usado.
CREATE TABLE IF NOT EXISTS invites (
  id uuid PRIMARY KEY,
  name text,
  email text,
  role text NOT NULL DEFAULT 'reviewer' CONSTRAINT invites_role_valid CHECK (role IN ('advisor','reviewer')),
  google_subject text,
  code_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invites_google_subject_idx ON invites (google_subject) WHERE google_subject IS NOT NULL;
CREATE TABLE IF NOT EXISTS leases (
  key text PRIMARY KEY,
  owner uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS user_profiles (
  id text PRIMARY KEY,
  google_subject text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  avatar_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY,
  level text NOT NULL,
  type text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
