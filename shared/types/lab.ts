export type Interval = '1h' | '4h' | '1d'
export const INTERVAL_MS: Record<Interval, number> = { '1h': 3600000, '4h': 14400000, '1d': 86400000 }
export interface Candle { openTime: number; closeTime: number; open: number; high: number; low: number; close: number; volume: number; quoteVolume: number }
export type SeriesKind = 'close' | 'volume' | 'sma' | 'ema' | 'rsi' | 'macd' | 'macdSignal' | 'macdHistogram' | 'bbUpper' | 'bbMiddle' | 'bbLower' | 'atr'
export interface SeriesOperand { kind: 'series'; series: SeriesKind; period: number; fast: number; slow: number; signal: number; deviation: number }
export interface ConstantOperand { kind: 'constant'; value: number }
export type Operand = SeriesOperand | ConstantOperand
export type Operator = 'gt' | 'lt' | 'gte' | 'lte' | 'crossAbove' | 'crossBelow'
export interface Condition { type: 'condition'; left: SeriesOperand; operator: Operator; right: Operand }
export interface RuleGroup { type: 'group'; logic: 'AND' | 'OR'; children: RuleNode[] }
export type RuleNode = Condition | RuleGroup
export interface StrategyDefinition { name: string; description: string; interval: Interval; entry: RuleGroup; exit: RuleGroup }
export interface Evaluation { decision: 'BUY' | 'SELL' | 'HOLD'; reason: string; values: Record<string, number | null> }
export interface Trade { id: string; experimentId?: string; symbol: string; side: 'BUY' | 'SELL'; time: number; price: number; quantity: number; quote: number; fee: number; pnl: number | null; reason: string; status: string; source: 'BACKTEST' | 'DEMO' }
export interface EquityPoint { time: number; equity: number; benchmark: number; drawdown: number }
export interface BacktestOptions { start: number; end: number; initialCapital: number; feeRate: number; slippageRate: number }
export interface BacktestResult { initialCapital: number; finalEquity: number; netPnl: number; returnPct: number; benchmarkReturnPct: number; maxDrawdownPct: number; winRate: number | null; profitFactor: number | null; closedTrades: number; totalFees: number; trades: Trade[]; equity: EquityPoint[]; coverage: { symbol: string; candles: number; first: number | null; last: number | null; warning: string | null }[]; engineVersion: string; dataHash?: string; generatedAt: string }
export interface MarketTicker { symbol: string; price: number; changePct: number; high: number; low: number; volume: number; quoteVolume: number }
