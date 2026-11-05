import { createHmac } from 'node:crypto'
import type { Candle, Interval, MarketTicker } from '../../shared/types/lab'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'

export const MARKET_BASE = 'https://data-api.binance.vision/api/v3'
export const DEMO_BASE = 'https://demo-api.binance.com/api/v3'
export class BinanceError extends Error {
  constructor(public code: number, message: string, public status: number, public uncertain = false) { super(message); this.name = 'BinanceError' }
}
type Parameters = Record<string, string | number | boolean | undefined>
interface Filter { filterType: string; minQty?: string; maxQty?: string; stepSize?: string; minNotional?: string; maxNotional?: string; applyMinToMarket?: boolean; applyMaxToMarket?: boolean; applyToMarket?: boolean; tickSize?: string }
export interface ExchangeSymbol { symbol: string; baseAsset: string; quoteAsset: string; status: string; isSpotTradingAllowed: boolean; quoteOrderQtyMarketAllowed: boolean; filters: Filter[]; orderTypes: string[]; quoteAssetPrecision: number; baseAssetPrecision: number }
export interface DemoAccount { canTrade: boolean; balances: { asset: string; free: string; locked: string }[]; makerCommission?: number; takerCommission?: number; commissionRates?: { maker: string; taker: string } }
export interface BinanceOrder { symbol: string; orderId: number; clientOrderId: string; status: string; executedQty: string; cummulativeQuoteQty: string; transactTime?: number; updateTime?: number }
export interface BinanceFill { id: number; orderId: number; price: string; qty: string; quoteQty: string; commission: string; commissionAsset: string; time: number; isBuyer: boolean }
let exchangeCache: { time: number; symbols: ExchangeSymbol[] } | undefined
let timeCache = { at: 0, offset: 0 }
function queryString(params: Parameters) { const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined) query.set(key, String(value)) }); return query }
async function request<T>(base: string, path: string, params: Parameters = {}, method = 'GET', signed = false): Promise<T> {
  const query = queryString(params)
  const headers: Record<string, string> = {}
  if (signed) {
    if (!process.env.BINANCE_DEMO_API_KEY || !process.env.BINANCE_DEMO_API_SECRET) throw new BinanceError(-2015, 'Configure as duas chaves da Binance Demo nas variáveis de ambiente.', 503)
    if (Date.now() - timeCache.at > 30000) {
      const start = Date.now()
      const clock = await request<{ serverTime: number }>(DEMO_BASE, '/time')
      timeCache = { at: Date.now(), offset: clock.serverTime - (start + Date.now()) / 2 }
    }
    query.set('timestamp', String(Math.round(Date.now() + timeCache.offset)))
    query.set('recvWindow', '5000')
    query.set('signature', createHmac('sha256', process.env.BINANCE_DEMO_API_SECRET).update(query.toString()).digest('hex'))
    headers['X-MBX-APIKEY'] = process.env.BINANCE_DEMO_API_KEY
  }
  let response: Response
  try { response = await fetch(`${base}${path}?${query}`, { method, headers, signal: AbortSignal.timeout(12000) }) }
  catch { throw new BinanceError(-1007, 'A Binance não respondeu a tempo. O estado da ordem precisa ser consultado.', 504, method === 'POST') }
  const data = await response.json() as { code?: number; msg?: string }
  if (!response.ok || (data.code !== undefined && data.code < 0)) {
    const uncertain = method === 'POST' && (response.status >= 500 || data.code === -1007 || data.code === -1006)
    throw new BinanceError(data.code ?? response.status, data.msg ?? `A Binance respondeu HTTP ${response.status}.`, response.status, uncertain)
  }
  return data as T
}
export async function exchangeSymbols(force = false): Promise<ExchangeSymbol[]> {
  if (!force && exchangeCache && Date.now() - exchangeCache.time < 600000) return exchangeCache.symbols
  const result = await request<{ symbols: ExchangeSymbol[] }>(DEMO_BASE, '/exchangeInfo')
  const symbols = result.symbols.filter(item => PORTFOLIO_SYMBOLS.includes(item.symbol))
  exchangeCache = { time: Date.now(), symbols }
  return symbols
}
export async function marketTickers(): Promise<MarketTicker[]> {
  const data = await request<Record<string, string>[]>(MARKET_BASE, '/ticker/24hr', { symbols: JSON.stringify(PORTFOLIO_SYMBOLS) })
  return data.map(row => ({ symbol: row.symbol!, price: Number(row.lastPrice), changePct: Number(row.priceChangePercent), high: Number(row.highPrice), low: Number(row.lowPrice), volume: Number(row.volume), quoteVolume: Number(row.quoteVolume) }))
}
export async function marketCandles(symbol: string, interval: Interval, options: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<Candle[]> {
  const rows = await request<(string | number)[][]>(MARKET_BASE, '/klines', { symbol, interval, ...options })
  return rows.map(row => ({ openTime: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]), closeTime: Number(row[6]), quoteVolume: Number(row[7]) }))
}
export const demoAccount = () => request<DemoAccount>(DEMO_BASE, '/account', { omitZeroBalances: true }, 'GET', true)
export const queryOrder = (symbol: string, clientOrderId: string) => request<BinanceOrder>(DEMO_BASE, '/order', { symbol, origClientOrderId: clientOrderId }, 'GET', true)
export const orderTrades = (symbol: string, orderId: string) => request<BinanceFill[]>(DEMO_BASE, '/myTrades', { symbol, orderId, limit: 1000 }, 'GET', true)
export const postOrder = (params: Parameters) => request<BinanceOrder>(DEMO_BASE, '/order', { ...params, type: 'MARKET', newOrderRespType: 'FULL' }, 'POST', true)
