/**
 * Conversão do banco criado antes de a estrutura ser escrita em português.
 * As funções puras traduzem os JSON gravados (definição de estratégia, opções e resultado de backtest
 * e valores de sinais); `migrarBancoLegado` copia as tabelas antigas para as novas e apaga as antigas.
 */
import type { DefinicaoEstrategia, NoRegra, Operando, OpcoesBacktest, ResultadoBacktest, TipoSerie, Operador } from '../../shared/types/lab'

type Objeto = Record<string, unknown>
const objeto = (valor: unknown): Objeto => (valor && typeof valor === 'object' ? valor : {}) as Objeto

const SERIES: Record<string, TipoSerie> = { close: 'fechamento', volume: 'volume', sma: 'sma', ema: 'ema', rsi: 'rsi', macd: 'macd', macdSignal: 'macdSinal', macdHistogram: 'macdHistograma', bbUpper: 'bbSuperior', bbMiddle: 'bbCentral', bbLower: 'bbInferior', atr: 'atr' }
const OPERADORES: Record<string, Operador> = { gt: 'maior', lt: 'menor', gte: 'maiorIgual', lte: 'menorIgual', crossAbove: 'cruzaAcima', crossBelow: 'cruzaAbaixo' }

/** Uma definição antiga tem `entry`; a nova, `entrada`. */
export const ehDefinicaoLegada = (valor: unknown) => 'entry' in objeto(valor)

function converterOperando(valor: unknown): Operando {
  const antigo = objeto(valor)
  if (antigo.kind === 'constant') return { tipo: 'constante', valor: Number(antigo.value) }
  return { tipo: 'serie', indicador: SERIES[String(antigo.series)] ?? (String(antigo.series) as TipoSerie), periodo: Number(antigo.period), rapido: Number(antigo.fast ?? 12), lento: Number(antigo.slow ?? 26), sinal: Number(antigo.signal ?? 9), desvio: Number(antigo.deviation ?? 2) }
}
function converterNo(valor: unknown): NoRegra {
  const antigo = objeto(valor)
  if (antigo.type === 'group') return { tipo: 'grupo', logica: antigo.logic === 'OR' ? 'OU' : 'E', filhos: (antigo.children as unknown[] ?? []).map(converterNo) }
  return { tipo: 'condicao', esquerda: converterOperando(antigo.left) as Extract<Operando, { tipo: 'serie' }>, operador: OPERADORES[String(antigo.operator)] ?? (String(antigo.operator) as Operador), direita: converterOperando(antigo.right) }
}
export function converterDefinicaoLegada(valor: unknown): DefinicaoEstrategia {
  if (!ehDefinicaoLegada(valor)) return valor as DefinicaoEstrategia
  const antiga = objeto(valor)
  return { nome: String(antiga.name ?? ''), descricao: String(antiga.description ?? ''), intervalo: antiga.interval as DefinicaoEstrategia['intervalo'], entrada: converterNo(antiga.entry) as DefinicaoEstrategia['entrada'], saida: converterNo(antiga.exit) as DefinicaoEstrategia['saida'] }
}
export function converterOpcoesLegadas(valor: unknown): OpcoesBacktest {
  const antigas = objeto(valor)
  if (!('start' in antigas)) return valor as OpcoesBacktest
  return { inicio: Number(antigas.start), fim: Number(antigas.end), capitalInicial: Number(antigas.initialCapital), taxa: Number(antigas.feeRate), slippage: Number(antigas.slippageRate) }
}
export function converterResultadoLegado(valor: unknown): ResultadoBacktest | null {
  if (valor === null || valor === undefined) return null
  const antigo = objeto(valor)
  if (!('initialCapital' in antigo)) return valor as ResultadoBacktest
  const numeroOuNulo = (x: unknown) => x === null || x === undefined ? null : Number(x)
  return {
    capitalInicial: Number(antigo.initialCapital),
    patrimonioFinal: Number(antigo.finalEquity),
    resultadoLiquido: Number(antigo.netPnl),
    retornoPct: Number(antigo.returnPct),
    retornoReferenciaPct: Number(antigo.benchmarkReturnPct),
    drawdownMaximoPct: Number(antigo.maxDrawdownPct),
    taxaAcerto: numeroOuNulo(antigo.winRate),
    fatorLucro: numeroOuNulo(antigo.profitFactor),
    operacoesFechadas: Number(antigo.closedTrades),
    taxasTotais: Number(antigo.totalFees),
    negociacoes: (antigo.trades as unknown[] ?? []).map(item => {
      const n = objeto(item)
      return { id: String(n.id), ...(n.experimentId ? { idExperimento: String(n.experimentId) } : {}), simbolo: String(n.symbol), lado: n.side as 'BUY' | 'SELL', tempo: Number(n.time), preco: Number(n.price), quantidade: Number(n.quantity), valor: Number(n.quote), taxa: Number(n.fee), resultado: numeroOuNulo(n.pnl), motivo: String(n.reason ?? ''), status: String(n.status ?? 'FILLED'), origem: n.source === 'DEMO' ? 'DEMO' : 'BACKTEST' }
    }),
    patrimonio: (antigo.equity as unknown[] ?? []).map(item => { const p = objeto(item); return { tempo: Number(p.time), patrimonio: Number(p.equity), referencia: Number(p.benchmark), drawdown: Number(p.drawdown) } }),
    cobertura: (antigo.coverage as unknown[] ?? []).map(item => { const c = objeto(item); return { simbolo: String(c.symbol), candles: Number(c.candles), primeiro: numeroOuNulo(c.first), ultimo: numeroOuNulo(c.last), aviso: c.warning === null || c.warning === undefined ? null : String(c.warning) } }),
    versaoMotor: String(antigo.engineVersion ?? ''),
    ...(antigo.dataHash ? { hashDados: String(antigo.dataHash) } : {}),
    geradoEm: String(antigo.generatedAt ?? ''),
  }
}
/** Chaves como `macdSignal(12,26,9)` passam a `macdSinal(12,26,9)`. */
export function converterValoresSinalLegados(valores: Record<string, number | null>): Record<string, number | null> {
  return Object.fromEntries(Object.entries(valores).map(([chave, valor]) => {
    const [, serie, resto] = /^([A-Za-z]+)(.*)$/.exec(chave) ?? [, chave, '']
    return [`${SERIES[serie!] ?? serie}${resto}`, valor]
  }))
}

const STATUS_EXPERIMENTO = "CASE status WHEN 'active' THEN 'ativo' WHEN 'paused' THEN 'pausado' WHEN 'closing' THEN 'encerrando' WHEN 'closed' THEN 'encerrado' WHEN 'blocked' THEN 'bloqueado' ELSE status END"
const STATUS_ORDEM = "CASE status WHEN 'CREATED' THEN 'CRIADA' WHEN 'SENDING' THEN 'ENVIANDO' WHEN 'UNKNOWN' THEN 'INCERTA' ELSE status END"
const ORIGEM_ORDEM = "CASE source WHEN 'STRATEGY' THEN 'ESTRATEGIA' WHEN 'CLOSE' THEN 'ENCERRAMENTO' ELSE source END"
const STATUS_BACKTEST = { queued: 'na_fila', running: 'executando', completed: 'concluido', failed: 'falhou' } as Record<string, string>
const DECISAO = "CASE decision WHEN 'HOLD' THEN 'MANTER' ELSE decision END"
const TIPO_REGISTRO = "CASE kind WHEN 'execution' THEN 'execucao' WHEN 'strategy' THEN 'estrategia' WHEN 'experiment' THEN 'experimento' WHEN 'control' THEN 'controle' ELSE kind END"

/** Copia em SQL as tabelas sem JSON a traduzir; a ordem respeita as chaves estrangeiras. */
const COPIAS_SQL = [
  'INSERT INTO estrategias (id, nome, descricao, versao_atual, criado_em) SELECT id, name, description, current_version, created_at FROM strategies ON CONFLICT DO NOTHING',
  // versoes_estrategia é copiada em TypeScript, entre estrategias e experimentos.
  null,
  `INSERT INTO experimentos (id, nome, id_versao_estrategia, orcamento, status, motivo, intervencoes_manuais, criado_em, processado_em, encerrado_em) SELECT id, name, strategy_version_id, budget, ${STATUS_EXPERIMENTO}, reason, manual_interventions, created_at, last_processed_at, closed_at FROM experiments ON CONFLICT DO NOTHING`,
  'INSERT INTO posicoes (id_experimento, simbolo, caixa_inicial, caixa, quantidade, custo_base, resultado_realizado, preco_marcacao, ultimo_candle_em) SELECT experiment_id, symbol, initial_cash, cash, quantity, cost_basis, realized_pnl, mark_price, last_candle_time FROM positions ON CONFLICT DO NOTHING',
  `INSERT INTO ordens (id, id_experimento, simbolo, lado, id_ordem_cliente, chave_deduplicacao, status, quantidade, valor_cotacao, quantidade_executada, valor_executado, id_ordem_binance, motivo, origem, ultimo_erro, criado_em, atualizado_em) SELECT id, experiment_id, symbol, side, client_order_id, replace(dedupe_key, 'close:', 'encerramento:'), ${STATUS_ORDEM}, quantity, quote_amount, executed_qty, executed_quote, binance_order_id, reason, ${ORIGEM_ORDEM}, last_error, created_at, updated_at FROM orders ON CONFLICT DO NOTHING`,
  'INSERT INTO execucoes (id, id_ordem, simbolo, lado, tempo, preco, quantidade, valor, comissao, ativo_comissao, resultado, criado_em) SELECT id, order_id, symbol, side, time, price, quantity, quote, commission, commission_asset, pnl, created_at FROM fills ON CONFLICT DO NOTHING',
  'INSERT INTO instantaneos (id_experimento, tempo, patrimonio, caixa, resultado_realizado) SELECT experiment_id, time, equity, cash, realized_pnl FROM snapshots ON CONFLICT DO NOTHING',
  "INSERT INTO configuracoes (id, envio_habilitado, impressao_conta, trabalhador_em, erro_trabalhador, criado_em) SELECT CASE id WHEN 'main' THEN 'principal' ELSE id END, trading_enabled, account_fingerprint, last_worker_at, last_worker_error, created_at FROM settings ON CONFLICT (id) DO UPDATE SET envio_habilitado = excluded.envio_habilitado, impressao_conta = excluded.impressao_conta, trabalhador_em = excluded.trabalhador_em, erro_trabalhador = excluded.erro_trabalhador, criado_em = excluded.criado_em",
  "INSERT INTO convites (id, nome, email, papel, sujeito_google, hash_codigo, expira_em, resgatado_em, revogado_em, criado_em) SELECT id, name, email, CASE role WHEN 'advisor' THEN 'orientador' ELSE 'avaliador' END, google_subject, token_hash, expires_at, redeemed_at, revoked_at, created_at FROM invites ON CONFLICT DO NOTHING",
  "INSERT INTO perfis_usuario (id, sujeito_google, nome, email, url_avatar, atualizado_em) SELECT regexp_replace(id, '^admin:', 'administrador:'), google_subject, name, email, avatar_url, updated_at FROM user_profiles ON CONFLICT DO NOTHING",
  `INSERT INTO registro_auditoria (id, nivel, tipo, mensagem, criado_em) SELECT id, CASE level WHEN 'warning' THEN 'aviso' ELSE level END, ${TIPO_REGISTRO}, message, created_at FROM audit_log ON CONFLICT DO NOTHING`,
]
// market_cache (refeito sob demanda), leases (travas de minutos) e login_attempts (sem uso) não são copiadas.
const TABELAS_LEGADAS = ['fills', 'snapshots', 'signals', 'positions', 'orders', 'experiments', 'backtests_legado', 'strategy_versions', 'strategies', 'market_cache', 'settings', 'invites', 'leases', 'login_attempts', 'user_profiles', 'audit_log']

export interface ClienteSql { query: (sql: string, parametros?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }

async function temBancoLegado(cliente: ClienteSql) {
  const { rows } = await cliente.query("SELECT to_regclass('public.strategies') IS NOT NULL AS existe")
  return Boolean(rows[0]?.existe)
}
/**
 * Roda antes da estrutura nova: `backtests` tem o mesmo nome nas duas versões, então a tabela antiga
 * passa a `backtests_legado` para a nova poder ser criada.
 */
export async function prepararBancoLegado(cliente: ClienteSql): Promise<void> {
  if (!await temBancoLegado(cliente)) return
  const { rows } = await cliente.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'backtests' AND column_name = 'strategy_version_id'")
  if (!rows.length) return
  await cliente.query('ALTER TABLE backtests RENAME TO backtests_legado')
  await cliente.query('ALTER TABLE backtests_legado RENAME CONSTRAINT backtests_pkey TO backtests_legado_pkey')
}
/** Roda depois da estrutura nova, na mesma transação. Não faz nada se não houver tabelas antigas. */
export async function migrarBancoLegado(cliente: ClienteSql): Promise<boolean> {
  if (!await temBancoLegado(cliente)) return false
  for (const comando of COPIAS_SQL) {
    if (comando) { await cliente.query(comando); continue }
    const versoes = await cliente.query('SELECT id, strategy_id, version, definition, created_at FROM strategy_versions')
    for (const v of versoes.rows) await cliente.query('INSERT INTO versoes_estrategia (id, id_estrategia, versao, definicao, criado_em) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [v.id, v.strategy_id, v.version, JSON.stringify(converterDefinicaoLegada(v.definition)), v.created_at])
  }
  const sinaisAntigos = await cliente.query(`SELECT id, experiment_id, symbol, candle_time, ${DECISAO} AS decisao, reason, "values", created_at FROM signals`)
  for (const s of sinaisAntigos.rows) await cliente.query('INSERT INTO sinais (id, id_experimento, simbolo, candle_em, decisao, motivo, valores, criado_em) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING', [s.id, s.experiment_id, s.symbol, s.candle_time, s.decisao, s.reason, JSON.stringify(converterValoresSinalLegados(s.values as Record<string, number | null>)), s.created_at])
  const testes = await cliente.query('SELECT id, strategy_version_id, definition, options, status, progress, result, error, created_at, completed_at FROM backtests_legado')
  for (const t of testes.rows) {
    const resultado = converterResultadoLegado(t.result)
    await cliente.query('INSERT INTO backtests (id, id_versao_estrategia, definicao, opcoes, status, progresso, resultado, erro, criado_em, concluido_em) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING', [t.id, t.strategy_version_id, JSON.stringify(converterDefinicaoLegada(t.definition)), JSON.stringify(converterOpcoesLegadas(t.options)), STATUS_BACKTEST[String(t.status)] ?? t.status, t.progress, resultado === null ? null : JSON.stringify(resultado), t.error, t.created_at, t.completed_at])
  }
  for (const tabela of TABELAS_LEGADAS) await cliente.query(`DROP TABLE IF EXISTS ${tabela} CASCADE`)
  return true
}
