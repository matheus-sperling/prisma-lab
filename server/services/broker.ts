import { randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDatabase } from '../database'
import { auditLog, experiments, fills, orders, positions, settings } from '../database/schema'
import { applyFill, composeClientOrderId, roundToStep } from '../../shared/engine/execution'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'
import { hashToken } from '../utils/secrets'
import { BinanceError, getDemoAccount, getBrokerSymbols, getOrderTrades, sendOrder, getOrder, type BrokerSymbol } from './binance'

// CRIADA, ENVIANDO e INCERTA são situações do laboratório; NEW, PARTIALLY_FILLED e PENDING_NEW vêm da Binance.
export const PENDING_STATUSES = ['CREATED', 'SENDING', 'NEW', 'PARTIALLY_FILLED', 'UNKNOWN', 'PENDING_NEW']
export async function logEvent(type: string, message: string, level: 'info' | 'warning' = 'info') { await getDatabase().insert(auditLog).values({ id: randomUUID(), type, message: message.slice(0, 800), level }) }
export function hasDemoCredentials() { return !!(process.env.BINANCE_DEMO_API_KEY && process.env.BINANCE_DEMO_API_SECRET) }
export function isTradingAllowedHere() { return process.env.ALLOW_DEMO_TRADING === 'true' && process.env.VERCEL_ENV !== 'preview' }
export async function ensureTradingEnabled() {
  if (!isTradingAllowedHere()) throw new Error('Envio demo desabilitado neste ambiente. Configure ALLOW_DEMO_TRADING=true após conectar a conta demo.')
  const [setting] = await getDatabase().select().from(settings).where(eq(settings.id, 'main'))
  if (!setting?.isTradingEnabled) throw new Error('O envio de ordens está pausado no controle geral.')
}
export async function verifyAccount() {
  const database = getDatabase(), account = await getDemoAccount()
  if (!account.canTrade) throw new Error('Esta chave demo não possui permissão para operar Spot.')
  const fingerprint = hashToken(process.env.BINANCE_DEMO_API_KEY!)
  const [setting] = await database.select().from(settings).where(eq(settings.id, 'main'))
  if (setting?.accountFingerprint && setting.accountFingerprint !== fingerprint) {
    const activeExperiments = await database.select({ id: experiments.id }).from(experiments).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked'])).limit(1)
    if (activeExperiments.length) throw new Error('A chave foi alterada com experimentos abertos. Reconecte a conta demo original antes de continuar.')
  }
  await database.update(settings).set({ accountFingerprint: fingerprint }).where(eq(settings.id, 'main'))
  return account
}
export async function reconcilePortfolio() {
  const database = getDatabase(), account = await verifyAccount()
  const heldQuantities = await database.select({ symbol: positions.symbol, quantity: sql<string>`sum(${positions.quantity})` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked'])).groupBy(positions.symbol)
  const balances = new Map(account.balances.map(item => [item.asset, new Decimal(item.free).plus(item.locked)]))
  const shortfalls = heldQuantities.filter(item => new Decimal(item.quantity).gt((balances.get(item.symbol.replace(/USDT$/, '')) ?? new Decimal(0)).plus('0.000000000001'))).map(item => item.symbol)
  const [reserved] = await database.select({ cash: sql<string>`coalesce(sum(${positions.cash}),0)` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
  if (new Decimal(reserved?.cash ?? 0).gt((balances.get('USDT') ?? new Decimal(0)).plus('0.000001'))) shortfalls.push('USDT')
  if (shortfalls.length) {
    const reason = `Saldo da conta diverge do livro dos experimentos: ${shortfalls.join(', ')}. Verifique operações externas ou taxas em outro ativo.`
    await database.update(settings).set({ isTradingEnabled: false, lastWorkerError: reason }).where(eq(settings.id, 'main'))
    throw new Error(reason)
  }
  return { account, reservedCash: reserved?.cash ?? '0' }
}
export async function reconcileIntent(intentId: string) {
  const database = getDatabase(), [intent] = await database.select().from(orders).where(eq(orders.id, intentId))
  if (!intent) return
  let order
  try { order = await getOrder(intent.symbol, intent.clientOrderId) }
  catch (error) {
    if (error instanceof BinanceError && error.code === -2013) {
      if (intent.status !== 'CREATED') await database.update(orders).set({ status: 'UNKNOWN', lastError: 'A ordem ainda não foi encontrada. O sistema não reenviará uma ordem com resultado incerto.', updatedAt: new Date() }).where(eq(orders.id, intentId))
      return
    }
    throw error
  }
  if (new Decimal(order.executedQty).gt(0)) {
    const trades = await getOrderTrades(intent.symbol, String(order.orderId))
    for (const trade of trades) {
      if (String(trade.orderId) !== String(order.orderId)) continue
      const fillId = `${intent.symbol}:${trade.id}`
      await database.transaction(async tx => {
        await tx.execute(sql`SELECT symbol FROM positions WHERE experiment_id=${intent.experimentId} AND symbol=${intent.symbol} FOR UPDATE`)
        const [previous] = await tx.select({ id: fills.id }).from(fills).where(eq(fills.id, fillId))
        if (previous) return
        const [balance] = await tx.select().from(positions).where(and(eq(positions.experimentId, intent.experimentId), eq(positions.symbol, intent.symbol)))
        if (!balance) throw new Error('Reserva do experimento não encontrada.')
        const next = applyFill(balance, { side: intent.side, price: trade.price, quantity: trade.qty, commission: trade.commission, commissionAsset: trade.commissionAsset, baseAsset: intent.symbol.replace(/USDT$/, '') })
        const pnl = intent.side === 'SELL' ? new Decimal(next.realizedPnl).minus(balance.realizedPnl).toFixed(18) : null
        await tx.insert(fills).values({ id: fillId, orderId: intentId, symbol: intent.symbol, side: intent.side, time: trade.time, price: trade.price, quantity: trade.qty, quoteAmount: trade.quoteQty, commission: trade.commission, commissionAsset: trade.commissionAsset, pnl })
        await tx.update(positions).set(next).where(and(eq(positions.experimentId, intent.experimentId), eq(positions.symbol, intent.symbol)))
        if (new Decimal(trade.commission).gt(0) && !['USDT', intent.symbol.replace(/USDT$/, '')].includes(trade.commissionAsset)) {
          await tx.update(experiments).set({ status: 'blocked', reason: `Taxa em ${trade.commissionAsset}: reconcilie a reserva de taxas antes de retomar este experimento.` }).where(eq(experiments.id, intent.experimentId))
        }
      })
    }
    // Uma ordem executada só termina depois que todas as execuções da corretora entraram no livro.
    const [recorded] = await database.select({ quantity: sql<string>`coalesce(sum(${fills.quantity}),0)` }).from(fills).where(eq(fills.orderId, intentId))
    if (!new Decimal(recorded?.quantity ?? 0).eq(order.executedQty)) {
      await database.update(orders).set({ status: 'UNKNOWN', lastError: 'Execução detectada; aguardando os negócios completos para reconciliar.', binanceOrderId: String(order.orderId), updatedAt: new Date() }).where(eq(orders.id, intentId))
      return
    }
  }
  await database.update(orders).set({ status: order.status, binanceOrderId: String(order.orderId), executedQuantity: order.executedQty, executedQuoteAmount: order.cummulativeQuoteQty, lastError: null, updatedAt: new Date() }).where(eq(orders.id, intentId))
}
export async function reconcilePendingOrders() {
  if (!hasDemoCredentials()) return
  await verifyAccount()
  const [setting] = await getDatabase().select().from(settings).where(eq(settings.id, 'main'))
  const canSend = isTradingAllowedHere() && !!setting?.isTradingEnabled
  const pending = await getDatabase().select().from(orders).where(inArray(orders.status, PENDING_STATUSES)).limit(100)
  for (const intent of pending) {
    if (intent.status === 'CREATED') { if (canSend) await sendIntent(intent.id) }
    else await reconcileIntent(intent.id)
  }
}
function validateSymbol(symbolInfo: BrokerSymbol | undefined) {
  if (!symbolInfo || symbolInfo.status !== 'TRADING' || !symbolInfo.isSpotTradingAllowed || !symbolInfo.orderTypes.includes('MARKET')) throw new Error('O par está indisponível para ordens Spot a mercado na conta demo.')
  return symbolInfo
}
export interface IntentInput { experimentId: string; symbol: string; side: 'BUY' | 'SELL'; deduplicationKey: string; price: number; reason: string; source?: 'STRATEGY' | 'CLOSE' | 'MANUAL' }
export async function createIntent(entry: IntentInput) {
  const database = getDatabase()
  await ensureTradingEnabled()
  const [existing] = await database.select().from(orders).where(eq(orders.deduplicationKey, entry.deduplicationKey))
  if (existing) return existing
  const [experiment] = await database.select().from(experiments).where(eq(experiments.id, entry.experimentId))
  if (!experiment || !['active', 'paused', 'closing'].includes(experiment.status)) throw new Error('Este experimento não aceita operações.')
  if (entry.side === 'BUY' && experiment.status !== 'active') throw new Error('Novas entradas estão pausadas neste experimento.')
  const [pending] = await database.select({ id: orders.id }).from(orders).where(and(eq(orders.experimentId, entry.experimentId), eq(orders.symbol, entry.symbol), inArray(orders.status, PENDING_STATUSES))).limit(1)
  if (pending) throw new Error('Esta moeda já possui uma ordem pendente de reconciliação neste experimento.')
  const [balance] = await database.select().from(positions).where(and(eq(positions.experimentId, entry.experimentId), eq(positions.symbol, entry.symbol)))
  if (!balance || !PORTFOLIO_SYMBOLS.includes(entry.symbol)) throw new Error('Moeda sem reserva neste experimento.')
  const symbolInfo = validateSymbol((await getBrokerSymbols()).find(item => item.symbol === entry.symbol))
  let quantity = '0', quoteAmount = '0'
  if (entry.side === 'BUY') {
    if (new Decimal(balance.quantity).gt(0)) throw new Error('O experimento já possui uma posição nesta moeda.')
    quoteAmount = new Decimal(balance.cash).div('1.01').toDecimalPlaces(Math.min(symbolInfo.quoteAssetPrecision, 8), Decimal.ROUND_DOWN).toFixed()
    quantity = new Decimal(quoteAmount).div(entry.price).toFixed()
  } else quantity = balance.quantity
  for (const filter of symbolInfo.filters.filter(item => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(item.filterType))) {
    quantity = roundToStep(quantity, filter.stepSize ?? '0')
    if (new Decimal(quantity).lt(filter.minQty ?? '0') || (new Decimal(filter.maxQty ?? '0').gt(0) && new Decimal(quantity).gt(filter.maxQty!))) throw new Error('Quantidade fora dos limites de lote da Binance.')
  }
  const notionalValue = entry.side === 'BUY' ? new Decimal(quoteAmount) : new Decimal(quantity).mul(entry.price)
  if (!notionalValue.gt(0) || !new Decimal(quantity).gt(0)) throw new Error('Saldo ou quantidade insuficiente para operar.')
  for (const filter of symbolInfo.filters.filter(item => ['NOTIONAL', 'MIN_NOTIONAL'].includes(item.filterType))) {
    if ((filter.applyMinToMarket ?? filter.applyToMarket ?? true) && notionalValue.lt(filter.minNotional ?? '0')) throw new Error(`Valor inferior ao mínimo do par (${filter.minNotional} USDT).`)
    if (filter.applyMaxToMarket && new Decimal(filter.maxNotional ?? '0').gt(0) && notionalValue.gt(filter.maxNotional!)) throw new Error('Valor superior ao máximo permitido para este par.')
  }
  const id = randomUUID()
  const [intent] = await database.insert(orders).values({ id, experimentId: entry.experimentId, symbol: entry.symbol, side: entry.side, clientOrderId: composeClientOrderId(entry.experimentId, id), deduplicationKey: entry.deduplicationKey, quantity, quoteAmount: entry.side === 'BUY' && symbolInfo.quoteOrderQtyMarketAllowed ? quoteAmount : '0', reason: entry.reason, source: entry.source ?? 'STRATEGY' }).onConflictDoNothing().returning()
  if (!intent) throw new Error('Esta operação já foi registrada.')
  await sendIntent(intent.id)
  const [updatedOrder] = await database.select().from(orders).where(eq(orders.id, intent.id))
  return updatedOrder!
}
export async function sendIntent(id: string) {
  const database = getDatabase(), [intent] = await database.select().from(orders).where(eq(orders.id, id))
  if (!intent || intent.status !== 'CREATED') return
  await ensureTradingEnabled()
  const [claimed] = await database.update(orders).set({ status: 'SENDING', updatedAt: new Date() }).where(and(eq(orders.id, id), eq(orders.status, 'CREATED'))).returning({ id: orders.id })
  if (!claimed) return
  try {
    const result = await sendOrder({ symbol: intent.symbol, side: intent.side, newClientOrderId: intent.clientOrderId, ...(intent.side === 'BUY' && new Decimal(intent.quoteAmount).gt(0) ? { quoteOrderQty: intent.quoteAmount } : { quantity: intent.quantity }) })
    await database.update(orders).set({ binanceOrderId: String(result.orderId), status: 'UNKNOWN', updatedAt: new Date() }).where(eq(orders.id, id))
    await reconcileIntent(id)
  } catch (error) {
    const isDefinitiveRejection = error instanceof BinanceError && !error.isUncertain
    // Uma falha depois do POST pode ter acontecido na reconciliação; uma ordem conhecida nunca vira rejeição.
    const [current] = await database.select({ binanceOrderId: orders.binanceOrderId }).from(orders).where(eq(orders.id, id))
    await database.update(orders).set({ status: isDefinitiveRejection && !current?.binanceOrderId ? 'REJECTED' : 'UNKNOWN', lastError: error instanceof Error ? error.message.slice(0, 600) : 'Falha de comunicação com a Binance.', updatedAt: new Date() }).where(eq(orders.id, id))
  }
}
