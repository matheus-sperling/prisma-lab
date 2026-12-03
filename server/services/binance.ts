import { createHmac } from 'node:crypto'
import type { Candle, Interval, MarketTicker } from '../../shared/types/lab'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'
import { translateBinanceError } from './binance-errors'

export const MARKET_BASE_URL = 'https://data-api.binance.vision/api/v3'
export const DEMO_BASE_URL = 'https://demo-api.binance.com/api/v3'
export class BinanceError extends Error {
  constructor(public code: number, message: string, public status: number, public isUncertain = false) { super(message); this.name = 'ErroBinance' }
}
// Os campos das interfaces abaixo seguem o protocolo da Binance e ficam em inglês.
type QueryParameters = Record<string, string | number | boolean | undefined>
interface Filter { filterType: string; minQty?: string; maxQty?: string; stepSize?: string; minNotional?: string; maxNotional?: string; applyMinToMarket?: boolean; applyMaxToMarket?: boolean; applyToMarket?: boolean; tickSize?: string }
export interface BrokerSymbol { symbol: string; baseAsset: string; quoteAsset: string; status: string; isSpotTradingAllowed: boolean; quoteOrderQtyMarketAllowed: boolean; filters: Filter[]; orderTypes: string[]; quoteAssetPrecision: number; baseAssetPrecision: number }
export interface DemoAccount { canTrade: boolean; balances: { asset: string; free: string; locked: string }[]; makerCommission?: number; takerCommission?: number; commissionRates?: { maker: string; taker: string } }
export interface BinanceOrder { symbol: string; orderId: number; clientOrderId: string; status: string; executedQty: string; cummulativeQuoteQty: string; transactTime?: number; updateTime?: number }
export interface BinanceFill { id: number; orderId: number; price: string; qty: string; quoteQty: string; commission: string; commissionAsset: string; time: number; isBuyer: boolean }
let brokerCache: { at: number; symbols: BrokerSymbol[] } | undefined
let clockCache = { at: 0, offset: 0 }
function composeQuery(parameters: QueryParameters) { const query = new URLSearchParams(); Object.entries(parameters).forEach(([key, value]) => { if (value !== undefined) query.set(key, String(value)) }); return query }
async function request<T>(base: string, path: string, parameters: QueryParameters = {}, method = 'GET', isSigned = false): Promise<T> {
  const query = composeQuery(parameters)
  const headers: Record<string, string> = {}
  if (isSigned) {
    if (!process.env.BINANCE_DEMO_API_KEY || !process.env.BINANCE_DEMO_API_SECRET) throw new BinanceError(-2015, 'Configure as duas chaves da Binance Demo nas variáveis de ambiente.', 503)
    if (Date.now() - clockCache.at > 30000) {
      const start = Date.now()
      const clock = await request<{ serverTime: number }>(DEMO_BASE_URL, '/time')
      clockCache = { at: Date.now(), offset: clock.serverTime - (start + Date.now()) / 2 }
    }
    query.set('timestamp', String(Math.round(Date.now() + clockCache.offset)))
    query.set('recvWindow', '5000')
    query.set('signature', createHmac('sha256', process.env.BINANCE_DEMO_API_SECRET).update(query.toString()).digest('hex'))
    headers['X-MBX-APIKEY'] = process.env.BINANCE_DEMO_API_KEY
  }
  let response: Response
  try { response = await fetch(`${base}${path}?${query}`, { method, headers, signal: AbortSignal.timeout(12000) }) }
  catch { throw new BinanceError(-1007, 'A Binance não respondeu a tempo. O estado da ordem precisa ser consultado.', 504, method === 'POST') }
  let data: { code?: number; msg?: string } | undefined
  try { data = await response.json() as { code?: number; msg?: string } } catch { data = undefined }
  if (!data) {
    // Corpo que não é JSON (página de erro de um proxy, por exemplo): num POST a ordem pode ter sido aceita.
    console.warn(`binance: ${method} ${path} respondeu HTTP ${response.status} sem JSON.`)
    const code = response.ok ? -1006 : response.status
    throw new BinanceError(code, translateBinanceError(code, undefined, response.status), response.status, method === 'POST')
  }
  if (!response.ok || (data.code !== undefined && data.code < 0)) {
    const code = data.code ?? response.status
    const isUncertain = method === 'POST' && (response.status >= 500 || code === -1007 || code === -1006)
    // O texto original da Binance fica só no log do servidor; o banco e a tela recebem a tradução.
    console.warn(`binance: ${method} ${path} respondeu HTTP ${response.status}, código ${code}: ${data.msg ?? '(sem mensagem)'}`)
    if (code === -1021) clockCache = { at: 0, offset: 0 }
    throw new BinanceError(code, translateBinanceError(code, data.msg, response.status), response.status, isUncertain)
  }
  return data as T
}
export async function getBrokerSymbols(force = false): Promise<BrokerSymbol[]> {
  if (!force && brokerCache && Date.now() - brokerCache.at < 600000) return brokerCache.symbols
  const result = await request<{ symbols: BrokerSymbol[] }>(DEMO_BASE_URL, '/exchangeInfo')
  const symbols = result.symbols.filter(item => PORTFOLIO_SYMBOLS.includes(item.symbol))
  brokerCache = { at: Date.now(), symbols }
  return symbols
}
export async function getMarketTickers(): Promise<MarketTicker[]> {
  const data = await request<Record<string, string>[]>(MARKET_BASE_URL, '/ticker/24hr', { symbols: JSON.stringify(PORTFOLIO_SYMBOLS) })
  return data.map(row => ({ symbol: row.symbol!, price: Number(row.lastPrice), changePercent: Number(row.priceChangePercent), high: Number(row.highPrice), low: Number(row.lowPrice), volume: Number(row.volume), quoteVolume: Number(row.quoteVolume) }))
}
/** `opcoes` usa os nomes de parâmetro da Binance (startTime, endTime, limit). */
export async function getMarketCandles(symbol: string, interval: Interval, options: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<Candle[]> {
  const rows = await request<(string | number)[][]>(MARKET_BASE_URL, '/klines', { symbol, interval, ...options })
  return rows.map(row => ({ openTime: Number(row[0]), open: Number(row[1]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]), volume: Number(row[5]), closeTime: Number(row[6]), quoteVolume: Number(row[7]) }))
}
export const getDemoAccount = () => request<DemoAccount>(DEMO_BASE_URL, '/account', { omitZeroBalances: true }, 'GET', true)
export const getOrder = (symbol: string, clientOrderId: string) => request<BinanceOrder>(DEMO_BASE_URL, '/order', { symbol, origClientOrderId: clientOrderId }, 'GET', true)
export const getOrderTrades = (symbol: string, orderId: string) => request<BinanceFill[]>(DEMO_BASE_URL, '/myTrades', { symbol, orderId, limit: 1000 }, 'GET', true)
/** Parâmetros aceitos pela Binance em POST /order. Os nomes são do protocolo e ficam em inglês. */
export type OrderParameters = { symbol: string; side: 'BUY' | 'SELL'; newClientOrderId: string; quoteOrderQty?: string; quantity?: string }
export const sendOrder = (parameters: OrderParameters) => request<BinanceOrder>(DEMO_BASE_URL, '/order', { ...parameters, type: 'MARKET', newOrderRespType: 'FULL' }, 'POST', true)
