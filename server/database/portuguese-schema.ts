/**
 * Conversão do banco criado quando a estrutura estava escrita em português.
 * As funções puras traduzem os JSON gravados (definição de estratégia, opções e resultado de backtest
 * e valores de sinais); `convertPortugueseDatabase` copia as tabelas antigas para as novas e apaga as antigas.
 * Um valor sem tradução conhecida interrompe a conversão: a transação inteira volta e nada se perde.
 */
import type { StrategyDefinition, RuleNode, Operand, SeriesOperand, BacktestOptions, BacktestResult, SeriesKind, Operator } from '../../shared/types/lab'

type JsonObject = Record<string, unknown>
const toObject = (value: unknown): JsonObject => (value && typeof value === 'object' ? value : {}) as JsonObject
const toNullableNumber = (value: unknown) => value === null || value === undefined ? null : Number(value)

/** Traduz um valor pela tabela e lança erro se ele não estiver nela. */
function translate<T extends string>(table: Record<string, T>, value: unknown, field: string): T {
  const key = String(value)
  if (!Object.hasOwn(table, key)) throw new Error(`Valor sem tradução em ${field}: ${JSON.stringify(value)}`)
  return table[key]!
}

const SERIES_KINDS: Record<string, SeriesKind> = { fechamento: 'close', volume: 'volume', sma: 'sma', ema: 'ema', rsi: 'rsi', macd: 'macd', macdSinal: 'macdSignal', macdHistograma: 'macdHistogram', bbSuperior: 'bollingerUpper', bbCentral: 'bollingerMiddle', bbInferior: 'bollingerLower', atr: 'atr' }
const OPERATORS: Record<string, Operator> = { maior: 'greaterThan', menor: 'lessThan', maiorIgual: 'greaterOrEqual', menorIgual: 'lessOrEqual', cruzaAcima: 'crossesAbove', cruzaAbaixo: 'crossesBelow' }
const LOGICS: Record<string, 'AND' | 'OR'> = { E: 'AND', OU: 'OR' }
const BACKTEST_STATUSES: Record<string, string> = { na_fila: 'queued', executando: 'running', concluido: 'completed', falhou: 'failed' }
const TRADE_SOURCES: Record<string, 'BACKTEST' | 'DEMO'> = { BACKTEST: 'BACKTEST', DEMO: 'DEMO' }

/** Uma definição em português tem `entrada`; a em inglês, `entry`. */
export const isPortugueseDefinition = (value: unknown) => 'entrada' in toObject(value)

function convertOperand(value: unknown): Operand {
  const operand = toObject(value)
  if (operand.tipo === 'constante') return { type: 'constant', value: Number(operand.valor) }
  if (operand.tipo !== 'serie') throw new Error(`Operando sem tradução: ${JSON.stringify(value)}`)
  return { type: 'series', series: translate(SERIES_KINDS, operand.indicador, 'operando.indicador'), period: Number(operand.periodo), fastPeriod: Number(operand.rapido ?? 12), slowPeriod: Number(operand.lento ?? 26), signalPeriod: Number(operand.sinal ?? 9), deviation: Number(operand.desvio ?? 2) }
}
function convertRuleNode(value: unknown): RuleNode {
  const node = toObject(value)
  if (node.tipo === 'grupo') return { type: 'group', logic: translate(LOGICS, node.logica, 'grupo.logica'), children: (node.filhos as unknown[] ?? []).map(convertRuleNode) }
  if (node.tipo !== 'condicao') throw new Error(`Regra sem tradução: ${JSON.stringify(value)}`)
  return { type: 'condition', left: convertOperand(node.esquerda) as SeriesOperand, operator: translate(OPERATORS, node.operador, 'condicao.operador'), right: convertOperand(node.direita) }
}
export function convertPortugueseDefinition(value: unknown): StrategyDefinition {
  if (!isPortugueseDefinition(value)) return value as StrategyDefinition
  const definition = toObject(value)
  return { name: String(definition.nome ?? ''), description: String(definition.descricao ?? ''), interval: definition.intervalo as StrategyDefinition['interval'], entry: convertRuleNode(definition.entrada) as StrategyDefinition['entry'], exit: convertRuleNode(definition.saida) as StrategyDefinition['exit'] }
}
export function convertPortugueseOptions(value: unknown): BacktestOptions {
  const options = toObject(value)
  if (!('inicio' in options)) return value as BacktestOptions
  return { startTime: Number(options.inicio), endTime: Number(options.fim), initialCapital: Number(options.capitalInicial), feeRate: Number(options.taxa), slippageRate: Number(options.slippage) }
}
export function convertPortugueseResult(value: unknown): BacktestResult | null {
  if (value === null || value === undefined) return null
  const result = toObject(value)
  if (!('capitalInicial' in result)) return value as BacktestResult
  return {
    initialCapital: Number(result.capitalInicial),
    finalEquity: Number(result.patrimonioFinal),
    netPnl: Number(result.resultadoLiquido),
    returnPercent: Number(result.retornoPct),
    benchmarkReturnPercent: Number(result.retornoReferenciaPct),
    maxDrawdownPercent: Number(result.drawdownMaximoPct),
    winRate: toNullableNumber(result.taxaAcerto),
    profitFactor: toNullableNumber(result.fatorLucro),
    closedTradeCount: Number(result.operacoesFechadas),
    totalFees: Number(result.taxasTotais),
    trades: (result.negociacoes as unknown[] ?? []).map(item => {
      const trade = toObject(item)
      return { id: String(trade.id), ...(trade.idExperimento ? { experimentId: String(trade.idExperimento) } : {}), symbol: String(trade.simbolo), side: trade.lado as 'BUY' | 'SELL', time: Number(trade.tempo), price: Number(trade.preco), quantity: Number(trade.quantidade), quoteAmount: Number(trade.valor), fee: Number(trade.taxa), pnl: toNullableNumber(trade.resultado), reason: String(trade.motivo ?? ''), status: String(trade.status ?? 'FILLED'), source: translate(TRADE_SOURCES, trade.origem ?? 'BACKTEST', 'negociacao.origem') }
    }),
    equityCurve: (result.patrimonio as unknown[] ?? []).map(item => { const point = toObject(item); return { time: Number(point.tempo), equity: Number(point.patrimonio), benchmark: Number(point.referencia), drawdown: Number(point.drawdown) } }),
    coverage: (result.cobertura as unknown[] ?? []).map(item => { const coverage = toObject(item); return { symbol: String(coverage.simbolo), candleCount: Number(coverage.candles), firstTime: toNullableNumber(coverage.primeiro), lastTime: toNullableNumber(coverage.ultimo), warning: coverage.aviso === null || coverage.aviso === undefined ? null : String(coverage.aviso) } }),
    engineVersion: String(result.versaoMotor ?? ''),
    ...(result.hashDados ? { dataHash: String(result.hashDados) } : {}),
    generatedAt: String(result.geradoEm ?? ''),
  }
}
/** Chaves como `macdSinal(12,26,9)` passam a `macdSignal(12,26,9)`. */
export function convertPortugueseSignalValues(values: Record<string, number | null>): Record<string, number | null> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    const [, series, parameters] = /^([A-Za-z]+)(.*)$/.exec(key) ?? [, key, '']
    return [`${translate(SERIES_KINDS, series, 'sinais.valores')}${parameters}`, value]
  }))
}

/** Monta um CASE que traduz cada valor conhecido e devolve NULL para o resto, para o check abaixo pegar. */
const sqlCase = (column: string, table: Record<string, string>) => `CASE ${column} ${Object.entries(table).map(([from, to]) => `WHEN '${from}' THEN '${to}'`).join(' ')} END`
const EXPERIMENT_STATUSES = { ativo: 'active', pausado: 'paused', encerrando: 'closing', encerrado: 'closed', bloqueado: 'blocked' }
// Status da ordem que vêm da Binance (NEW, FILLED…) ficam como estão.
const ORDER_STATUSES = { CRIADA: 'CREATED', ENVIANDO: 'SENDING', INCERTA: 'UNKNOWN', NEW: 'NEW', PARTIALLY_FILLED: 'PARTIALLY_FILLED', FILLED: 'FILLED', CANCELED: 'CANCELED', PENDING_CANCEL: 'PENDING_CANCEL', REJECTED: 'REJECTED', EXPIRED: 'EXPIRED', EXPIRED_IN_MATCH: 'EXPIRED_IN_MATCH' }
const ORDER_SOURCES = { ESTRATEGIA: 'STRATEGY', ENCERRAMENTO: 'CLOSE', MANUAL: 'MANUAL' }
const DECISIONS = { BUY: 'BUY', SELL: 'SELL', MANTER: 'HOLD' }
const INVITE_ROLES = { orientador: 'advisor', avaliador: 'reviewer' }
const AUDIT_LEVELS = { info: 'info', aviso: 'warning' }
const AUDIT_TYPES = { execucao: 'execution', estrategia: 'strategy', experimento: 'experiment', controle: 'control', backtest: 'backtest' }

/**
 * Antes de copiar, confere que toda coluna de valor fechado só tem valores com tradução.
 * Assim um valor novo que o mapa não conhece para a migração com uma mensagem clara.
 */
const VALUE_CHECKS: [table: string, column: string, values: Record<string, string>][] = [
  ['experimentos', 'status', EXPERIMENT_STATUSES],
  ['ordens', 'status', ORDER_STATUSES],
  ['ordens', 'origem', ORDER_SOURCES],
  ['sinais', 'decisao', DECISIONS],
  ['backtests_portuguese', 'status', BACKTEST_STATUSES],
  ['convites', 'papel', INVITE_ROLES],
  ['registro_auditoria', 'nivel', AUDIT_LEVELS],
  ['registro_auditoria', 'tipo', AUDIT_TYPES],
]

/** Copia em SQL as tabelas sem JSON a traduzir; a ordem respeita as chaves estrangeiras. */
const SQL_COPIES = [
  'INSERT INTO strategies (id, name, description, current_version, created_at) SELECT id, nome, descricao, versao_atual, criado_em FROM estrategias ON CONFLICT DO NOTHING',
  // strategy_versions é copiada em TypeScript, entre strategies e experiments.
  null,
  `INSERT INTO experiments (id, name, strategy_version_id, budget, status, reason, manual_intervention_count, created_at, last_processed_at, closed_at) SELECT id, nome, id_versao_estrategia, orcamento, ${sqlCase('status', EXPERIMENT_STATUSES)}, motivo, intervencoes_manuais, criado_em, processado_em, encerrado_em FROM experimentos ON CONFLICT DO NOTHING`,
  'INSERT INTO positions (experiment_id, symbol, initial_cash, cash, quantity, cost_basis, realized_pnl, mark_price, last_candle_time) SELECT id_experimento, simbolo, caixa_inicial, caixa, quantidade, custo_base, resultado_realizado, preco_marcacao, ultimo_candle_em FROM posicoes ON CONFLICT DO NOTHING',
  `INSERT INTO orders (id, experiment_id, symbol, side, client_order_id, deduplication_key, status, quantity, quote_amount, executed_quantity, executed_quote_amount, binance_order_id, reason, source, last_error, created_at, updated_at) SELECT id, id_experimento, simbolo, lado, id_ordem_cliente, regexp_replace(chave_deduplicacao, '^encerramento:', 'close:'), ${sqlCase('status', ORDER_STATUSES)}, quantidade, valor_cotacao, quantidade_executada, valor_executado, id_ordem_binance, motivo, ${sqlCase('origem', ORDER_SOURCES)}, ultimo_erro, criado_em, atualizado_em FROM ordens ON CONFLICT DO NOTHING`,
  'INSERT INTO fills (id, order_id, symbol, side, time, price, quantity, quote_amount, commission, commission_asset, pnl, created_at) SELECT id, id_ordem, simbolo, lado, tempo, preco, quantidade, valor, comissao, ativo_comissao, resultado, criado_em FROM execucoes ON CONFLICT DO NOTHING',
  'INSERT INTO snapshots (experiment_id, time, equity, cash, realized_pnl) SELECT id_experimento, tempo, patrimonio, caixa, resultado_realizado FROM instantaneos ON CONFLICT DO NOTHING',
  "INSERT INTO settings (id, is_trading_enabled, account_fingerprint, last_worker_at, last_worker_error, created_at) SELECT CASE id WHEN 'principal' THEN 'main' ELSE id END, envio_habilitado, impressao_conta, trabalhador_em, erro_trabalhador, criado_em FROM configuracoes ON CONFLICT (id) DO UPDATE SET is_trading_enabled = excluded.is_trading_enabled, account_fingerprint = excluded.account_fingerprint, last_worker_at = excluded.last_worker_at, last_worker_error = excluded.last_worker_error, created_at = excluded.created_at",
  `INSERT INTO invites (id, name, email, role, google_subject, code_hash, expires_at, redeemed_at, revoked_at, created_at) SELECT id, nome, email, ${sqlCase('papel', INVITE_ROLES)}, sujeito_google, hash_codigo, expira_em, resgatado_em, revogado_em, criado_em FROM convites ON CONFLICT DO NOTHING`,
  "INSERT INTO user_profiles (id, google_subject, name, email, avatar_url, updated_at) SELECT regexp_replace(id, '^administrador:', 'admin:'), sujeito_google, nome, email, url_avatar, atualizado_em FROM perfis_usuario ON CONFLICT DO NOTHING",
  `INSERT INTO audit_log (id, level, type, message, created_at) SELECT id, ${sqlCase('nivel', AUDIT_LEVELS)}, ${sqlCase('tipo', AUDIT_TYPES)}, mensagem, criado_em FROM registro_auditoria ON CONFLICT DO NOTHING`,
]
// cache_mercado (refeito sob demanda) e concessoes (travas de minutos) não são copiadas.
const PORTUGUESE_TABLES = ['execucoes', 'instantaneos', 'sinais', 'posicoes', 'ordens', 'experimentos', 'backtests_portuguese', 'versoes_estrategia', 'estrategias', 'cache_mercado', 'configuracoes', 'convites', 'concessoes', 'perfis_usuario', 'registro_auditoria']
/** Tabelas copiadas, em português e em inglês, para conferir as contagens depois da conversão. */
export const COPIED_TABLES: [portuguese: string, english: string][] = [['estrategias', 'strategies'], ['versoes_estrategia', 'strategy_versions'], ['experimentos', 'experiments'], ['posicoes', 'positions'], ['ordens', 'orders'], ['execucoes', 'fills'], ['sinais', 'signals'], ['backtests_portuguese', 'backtests'], ['instantaneos', 'snapshots'], ['convites', 'invites'], ['perfis_usuario', 'user_profiles'], ['registro_auditoria', 'audit_log']]

export interface SqlClient { query: (sql: string, parameters?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }

export async function hasPortugueseDatabase(client: SqlClient) {
  const { rows } = await client.query("SELECT to_regclass('public.estrategias') IS NOT NULL AS has_tables")
  return Boolean(rows[0]?.has_tables)
}
/**
 * Roda antes da estrutura nova: `backtests` tem o mesmo nome nas duas versões, então a tabela em português
 * passa a `backtests_portuguese` para a nova poder ser criada.
 */
export async function preparePortugueseDatabase(client: SqlClient): Promise<void> {
  if (!await hasPortugueseDatabase(client)) return
  const { rows } = await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'backtests' AND column_name = 'id_versao_estrategia'")
  if (!rows.length) return
  await client.query('ALTER TABLE backtests RENAME TO backtests_portuguese')
  await client.query('ALTER TABLE backtests_portuguese RENAME CONSTRAINT backtests_pkey TO backtests_portuguese_pkey')
}
/** Conta as linhas das tabelas em português, para comparar com as em inglês depois da cópia. */
export async function countPortugueseRows(client: SqlClient): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const [portuguese, english] of COPIED_TABLES) counts[english] = Number((await client.query(`SELECT count(*) FROM ${portuguese}`)).rows[0]?.count ?? 0)
  return counts
}
/** Roda depois da estrutura nova, na mesma transação. Não faz nada se não houver tabelas em português. */
export async function convertPortugueseDatabase(client: SqlClient): Promise<boolean> {
  if (!await hasPortugueseDatabase(client)) return false
  for (const [table, column, values] of VALUE_CHECKS) {
    const { rows } = await client.query(`SELECT DISTINCT ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL AND NOT (${column} = ANY($1))`, [Object.keys(values)])
    if (rows.length) throw new Error(`Valor sem tradução em ${table}.${column}: ${rows.map(row => JSON.stringify(row.value)).join(', ')}`)
  }
  for (const command of SQL_COPIES) {
    if (command) { await client.query(command); continue }
    const versions = await client.query('SELECT id, id_estrategia, versao, definicao, criado_em FROM versoes_estrategia')
    for (const version of versions.rows) await client.query('INSERT INTO strategy_versions (id, strategy_id, version, definition, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [version.id, version.id_estrategia, version.versao, JSON.stringify(convertPortugueseDefinition(version.definicao)), version.criado_em])
  }
  const signals = await client.query(`SELECT id, id_experimento, simbolo, candle_em, ${sqlCase('decisao', DECISIONS)} AS decision, motivo, valores, criado_em FROM sinais`)
  for (const signal of signals.rows) await client.query('INSERT INTO signals (id, experiment_id, symbol, candle_time, decision, reason, "values", created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING', [signal.id, signal.id_experimento, signal.simbolo, signal.candle_em, signal.decision, signal.motivo, JSON.stringify(convertPortugueseSignalValues(signal.valores as Record<string, number | null>)), signal.criado_em])
  const backtests = await client.query('SELECT id, id_versao_estrategia, definicao, opcoes, status, progresso, resultado, erro, criado_em, concluido_em FROM backtests_portuguese')
  for (const backtest of backtests.rows) {
    const result = convertPortugueseResult(backtest.resultado)
    await client.query('INSERT INTO backtests (id, strategy_version_id, definition, options, status, progress, result, error, created_at, completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING', [backtest.id, backtest.id_versao_estrategia, JSON.stringify(convertPortugueseDefinition(backtest.definicao)), JSON.stringify(convertPortugueseOptions(backtest.opcoes)), translate(BACKTEST_STATUSES, backtest.status, 'backtests.status'), backtest.progresso, result === null ? null : JSON.stringify(result), backtest.erro, backtest.criado_em, backtest.concluido_em])
  }
  return true
}
/** Apaga as tabelas em português; roda só depois de as contagens conferirem. */
export async function dropPortugueseTables(client: SqlClient): Promise<void> {
  for (const table of PORTUGUESE_TABLES) await client.query(`DROP TABLE IF EXISTS ${table} CASCADE`)
}
