import { pgTable, text, uuid, integer, boolean, timestamp, numeric, jsonb, bigint, primaryKey, uniqueIndex, index } from 'drizzle-orm/pg-core'
import type { StrategyDefinition, BacktestOptions, BacktestResult, Candle, Decision } from '../../shared/types/lab'
import type { InviteRole } from '../../shared/types/api'

// Espelha server/database/migrations/0001_schema.sql.
const money = (name: string) => numeric(name, { precision: 38, scale: 18 }).notNull().default('0')
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const instant = (name: string) => timestamp(name, { withTimezone: true })
export const INVITE_ROLES = ['advisor', 'reviewer'] as const satisfies readonly InviteRole[]

export const strategies = pgTable('strategies', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  currentVersion: integer('current_version').notNull().default(1),
  createdAt: createdAt(),
})
export const strategyVersions = pgTable('strategy_versions', {
  id: uuid('id').primaryKey(),
  strategyId: uuid('strategy_id').notNull().references(() => strategies.id),
  version: integer('version').notNull(),
  definition: jsonb('definition').$type<StrategyDefinition>().notNull(),
  createdAt: createdAt(),
}, table => [uniqueIndex('strategy_versions_unique').on(table.strategyId, table.version)])
export const experiments = pgTable('experiments', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  strategyVersionId: uuid('strategy_version_id').notNull().references(() => strategyVersions.id),
  budget: money('budget'),
  status: text('status').notNull().default('active'),
  reason: text('reason'),
  manualInterventionCount: integer('manual_intervention_count').notNull().default(0),
  createdAt: createdAt(),
  lastProcessedAt: instant('last_processed_at'),
  closedAt: instant('closed_at'),
})
export const positions = pgTable('positions', {
  experimentId: uuid('experiment_id').notNull().references(() => experiments.id),
  symbol: text('symbol').notNull(),
  initialCash: money('initial_cash'),
  cash: money('cash'),
  quantity: money('quantity'),
  costBasis: money('cost_basis'),
  realizedPnl: money('realized_pnl'),
  markPrice: money('mark_price'),
  lastCandleTime: bigint('last_candle_time', { mode: 'number' }).notNull().default(0),
}, table => [primaryKey({ columns: [table.experimentId, table.symbol] })])
export const orders = pgTable('orders', {
  id: uuid('id').primaryKey(),
  experimentId: uuid('experiment_id').notNull().references(() => experiments.id),
  symbol: text('symbol').notNull(),
  side: text('side').$type<'BUY' | 'SELL'>().notNull(),
  clientOrderId: text('client_order_id').notNull().unique(),
  deduplicationKey: text('deduplication_key').notNull().unique(),
  status: text('status').notNull().default('CREATED'),
  quantity: money('quantity'),
  quoteAmount: money('quote_amount'),
  executedQuantity: money('executed_quantity'),
  executedQuoteAmount: money('executed_quote_amount'),
  binanceOrderId: text('binance_order_id'),
  reason: text('reason').notNull(),
  source: text('source').notNull().default('STRATEGY'),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
}, table => [index('orders_status_idx').on(table.status), index('orders_experiment_idx').on(table.experimentId, table.createdAt.desc())])
export const fills = pgTable('fills', {
  id: text('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  symbol: text('symbol').notNull(),
  side: text('side').$type<'BUY' | 'SELL'>().notNull(),
  time: bigint('time', { mode: 'number' }).notNull(),
  price: money('price'),
  quantity: money('quantity'),
  quoteAmount: money('quote_amount'),
  commission: money('commission'),
  commissionAsset: text('commission_asset').notNull(),
  pnl: numeric('pnl', { precision: 38, scale: 18 }),
  createdAt: createdAt(),
}, table => [index('fills_time_idx').on(table.time.desc())])
export const signals = pgTable('signals', {
  id: uuid('id').primaryKey(),
  experimentId: uuid('experiment_id').notNull().references(() => experiments.id),
  symbol: text('symbol').notNull(),
  candleTime: bigint('candle_time', { mode: 'number' }).notNull(),
  decision: text('decision').$type<Decision>().notNull(),
  reason: text('reason').notNull(),
  values: jsonb('values').$type<Record<string, number | null>>().notNull(),
  createdAt: createdAt(),
}, table => [uniqueIndex('signals_candle_unique').on(table.experimentId, table.symbol, table.candleTime), index('signals_created_idx').on(table.createdAt.desc())])
export const backtests = pgTable('backtests', {
  id: uuid('id').primaryKey(),
  strategyVersionId: uuid('strategy_version_id').notNull().references(() => strategyVersions.id),
  definition: jsonb('definition').$type<StrategyDefinition>().notNull(),
  options: jsonb('options').$type<BacktestOptions>().notNull(),
  status: text('status').notNull().default('queued'),
  progress: integer('progress').notNull().default(0),
  result: jsonb('result').$type<BacktestResult>(),
  error: text('error'),
  createdAt: createdAt(),
  completedAt: instant('completed_at'),
})
export const marketCache = pgTable('market_cache', {
  key: text('key').primaryKey(),
  symbol: text('symbol').notNull(),
  candles: jsonb('candles').$type<Candle[]>().notNull(),
  createdAt: createdAt(),
}, table => [index('market_cache_created_idx').on(table.createdAt)])
export const snapshots = pgTable('snapshots', {
  experimentId: uuid('experiment_id').notNull().references(() => experiments.id),
  time: bigint('time', { mode: 'number' }).notNull(),
  equity: money('equity'),
  cash: money('cash'),
  realizedPnl: money('realized_pnl'),
}, table => [primaryKey({ columns: [table.experimentId, table.time] })])
export const settings = pgTable('settings', {
  id: text('id').primaryKey(),
  isTradingEnabled: boolean('is_trading_enabled').notNull().default(false),
  accountFingerprint: text('account_fingerprint'),
  lastWorkerAt: instant('last_worker_at'),
  lastWorkerError: text('last_worker_error'),
  createdAt: createdAt(),
})
export const invites = pgTable('invites', {
  id: uuid('id').primaryKey(),
  name: text('name'),
  email: text('email'),
  role: text('role', { enum: INVITE_ROLES }).notNull().default('reviewer'),
  googleSubject: text('google_subject'),
  codeHash: text('code_hash').notNull().unique(),
  expiresAt: instant('expires_at').notNull(),
  redeemedAt: instant('redeemed_at'),
  revokedAt: instant('revoked_at'),
  createdAt: createdAt(),
})
export const leases = pgTable('leases', {
  key: text('key').primaryKey(),
  owner: uuid('owner').notNull(),
  expiresAt: instant('expires_at').notNull(),
})
export const userProfiles = pgTable('user_profiles', {
  id: text('id').primaryKey(),
  googleSubject: text('google_subject').notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  avatarUrl: text('avatar_url'),
  updatedAt: instant('updated_at').notNull().defaultNow(),
})
export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey(),
  level: text('level').$type<'info' | 'warning'>().notNull(),
  type: text('type').notNull(),
  message: text('message').notNull(),
  createdAt: createdAt(),
})
