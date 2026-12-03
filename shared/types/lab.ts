export type Interval = '1h' | '4h' | '1d'
export const INTERVAL_MS: Record<Interval, number> = { '1h': 3600000, '4h': 14400000, '1d': 86400000 }
export interface Candle { openTime: number; closeTime: number; open: number; high: number; low: number; close: number; volume: number; quoteVolume: number }
export type SeriesKind = 'close' | 'volume' | 'sma' | 'ema' | 'rsi' | 'macd' | 'macdSignal' | 'macdHistogram' | 'bollingerUpper' | 'bollingerMiddle' | 'bollingerLower' | 'atr'
export interface SeriesOperand { type: 'series'; series: SeriesKind; period: number; fastPeriod: number; slowPeriod: number; signalPeriod: number; deviation: number }
export interface ConstantOperand { type: 'constant'; value: number }
export type Operand = SeriesOperand | ConstantOperand
export type Operator = 'greaterThan' | 'lessThan' | 'greaterOrEqual' | 'lessOrEqual' | 'crossesAbove' | 'crossesBelow'
export type Logic = 'AND' | 'OR'
export interface Condition { type: 'condition'; left: SeriesOperand; operator: Operator; right: Operand }
export interface RuleGroup { type: 'group'; logic: Logic; children: RuleNode[] }
export type RuleNode = Condition | RuleGroup
export interface StrategyDefinition { name: string; description: string; interval: Interval; entry: RuleGroup; exit: RuleGroup }
export type Decision = 'BUY' | 'SELL' | 'HOLD'
export interface Evaluation { decision: Decision; reason: string; values: Record<string, number | null> }
export interface Trade { id: string; experimentId?: string; symbol: string; side: 'BUY' | 'SELL'; time: number; price: number; quantity: number; quoteAmount: number; fee: number; pnl: number | null; reason: string; status: string; source: 'BACKTEST' | 'DEMO' }
export interface EquityPoint { time: number; equity: number; benchmark: number; drawdown: number }
export interface BacktestOptions { startTime: number; endTime: number; initialCapital: number; feeRate: number; slippageRate: number }
export interface SymbolCoverage { symbol: string; candleCount: number; firstTime: number | null; lastTime: number | null; warning: string | null }
export interface BacktestResult { initialCapital: number; finalEquity: number; netPnl: number; returnPercent: number; benchmarkReturnPercent: number; maxDrawdownPercent: number; winRate: number | null; profitFactor: number | null; closedTradeCount: number; totalFees: number; trades: Trade[]; equityCurve: EquityPoint[]; coverage: SymbolCoverage[]; engineVersion: string; dataHash?: string; generatedAt: string }
export interface MarketTicker { symbol: string; price: number; changePercent: number; high: number; low: number; volume: number; quoteVolume: number }
