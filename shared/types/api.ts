import type { BacktestOptions, BacktestResult, StrategyDefinition, Decision } from './lab'
export type InviteRole = 'advisor' | 'reviewer'
export type LabRole = 'admin' | InviteRole
export interface LabInvite { id: string; name: string | null; email: string | null; role: InviteRole; expiresAt: string; redeemedAt: string | null; revokedAt: string | null }
export interface StrategyRow { id: string; name: string; description: string; currentVersion: number; versionId: string; definition: StrategyDefinition; createdAt: string }
export interface Experiment { id: string; name: string; strategyVersionId: string; budget: string; status: string; reason: string | null; manualInterventionCount: number; createdAt: string; lastProcessedAt: string | null; closedAt: string | null }
export interface ExperimentRow { experiment: Experiment; definition: StrategyDefinition; strategyId: string }
export interface Position { experimentId: string; symbol: string; initialCash: string; cash: string; quantity: string; costBasis: string; realizedPnl: string; markPrice: string; lastCandleTime: number }
export interface Order { id: string; experimentId: string; symbol: string; side: 'BUY' | 'SELL'; status: string; clientOrderId: string; quantity: string; quoteAmount: string; executedQuantity: string; executedQuoteAmount: string; binanceOrderId: string | null; reason: string; source: string; lastError: string | null; createdAt: string; updatedAt: string }
export interface FillRow { fill: { id: string; orderId: string; symbol: string; side: 'BUY' | 'SELL'; time: number; price: string; quantity: string; quoteAmount: string; commission: string; commissionAsset: string; pnl: string | null }; experimentId: string; reason: string }
export interface Signal { id: string; experimentId: string; symbol: string; candleTime: number; decision: Decision; reason: string; values: Record<string, number | null>; createdAt: string }
export type BacktestMetrics = Pick<BacktestResult, 'returnPercent' | 'netPnl' | 'maxDrawdownPercent' | 'winRate' | 'closedTradeCount' | 'benchmarkReturnPercent'>
export interface BacktestSummary { id: string; definition: StrategyDefinition; options: BacktestOptions; status: string; progress: number; error: string | null; createdAt: string; completedAt: string | null; metrics: BacktestMetrics | null }
export interface LabState { experiments: ExperimentRow[]; positions: Position[]; orders: Order[]; fills: FillRow[]; signals: Signal[]; settings: { isTradingEnabled: boolean; lastWorkerAt: string | null; lastWorkerError: string | null; hasDemoCredentials: boolean; isTradingAllowedHere: boolean }; backtests: BacktestSummary[]; strategies: StrategyRow[]; auditEntries: { id: string; type: string; level: string; message: string; createdAt: string }[]; user: { id: string; name: string; role: LabRole }; updatedAt: number }
export interface BacktestDetail extends BacktestSummary { result: BacktestResult | null; totalTradeCount?: number }
