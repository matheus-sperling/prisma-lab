import { randomUUID } from 'node:crypto'
import Decimal from 'decimal.js'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { auditLog, experiments, fills, orders, positions, settings } from '../db/schema'
import { accountFill, clientOrderId, floorStep } from '../../shared/engine/execution'
import { PORTFOLIO_SYMBOLS } from '../../shared/data/portfolio'
import { hashToken } from '../utils/password'
import { BinanceError, demoAccount, exchangeSymbols, orderTrades, postOrder, queryOrder, type ExchangeSymbol } from './binance'

export const PENDING_STATUSES = ['CREATED', 'SENDING', 'NEW', 'PARTIALLY_FILLED', 'UNKNOWN', 'PENDING_NEW']
export async function logEvent(kind: string, message: string, level = 'info') { await getDb().insert(auditLog).values({ id: randomUUID(), kind, message: message.slice(0, 800), level }) }
export function demoCredentialsReady() { return !!(process.env.BINANCE_DEMO_API_KEY && process.env.BINANCE_DEMO_API_SECRET) }
export function environmentAllowsTrading() { return process.env.ALLOW_DEMO_TRADING === 'true' && process.env.VERCEL_ENV !== 'preview' }
export async function assertTradingEnabled() {
  if (!environmentAllowsTrading()) throw new Error('Envio demo desabilitado neste ambiente. Configure ALLOW_DEMO_TRADING=true após conectar a conta demo.')
  const [config] = await getDb().select().from(settings).where(eq(settings.id, 'main'))
  if (!config?.tradingEnabled) throw new Error('O envio de ordens está pausado no controle geral.')
}
export async function verifyAccount() {
  const db = getDb(), account = await demoAccount()
  if (!account.canTrade) throw new Error('Esta chave demo não possui permissão para operar Spot.')
  const fingerprint = hashToken(process.env.BINANCE_DEMO_API_KEY!)
  const [config] = await db.select().from(settings).where(eq(settings.id, 'main'))
  if (config?.accountFingerprint && config.accountFingerprint !== fingerprint) {
    const active = await db.select({ id: experiments.id }).from(experiments).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked'])).limit(1)
    if (active.length) throw new Error('A chave foi alterada com experimentos abertos. Reconecte a conta demo original antes de continuar.')
  }
  await db.update(settings).set({ accountFingerprint: fingerprint }).where(eq(settings.id, 'main'))
  return account
}
export async function reconcileWallet() {
  const db = getDb(), account = await verifyAccount()
  const owned = await db.select({ symbol: positions.symbol, quantity: sql<string>`sum(${positions.quantity})` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked'])).groupBy(positions.symbol)
  const balances = new Map(account.balances.map(item => [item.asset, new Decimal(item.free).plus(item.locked)]))
  const shortages = owned.filter(item => new Decimal(item.quantity).gt((balances.get(item.symbol.replace(/USDT$/, '')) ?? new Decimal(0)).plus('0.000000000001'))).map(item => item.symbol)
  const [reserved] = await db.select({ cash: sql<string>`coalesce(sum(${positions.cash}),0)` }).from(positions).innerJoin(experiments, eq(experiments.id, positions.experimentId)).where(inArray(experiments.status, ['active', 'paused', 'closing', 'blocked']))
  if (new Decimal(reserved?.cash ?? 0).gt((balances.get('USDT') ?? new Decimal(0)).plus('0.000001'))) shortages.push('USDT')
  if (shortages.length) {
    const reason = `Saldo da conta diverge do livro dos experimentos: ${shortages.join(', ')}. Verifique operações externas ou taxas em outro ativo.`
    await db.update(settings).set({ tradingEnabled: false, lastWorkerError: reason }).where(eq(settings.id, 'main'))
    throw new Error(reason)
  }
  return { account, reservedCash: reserved?.cash ?? '0' }
}
export async function reconcileIntent(intentId: string) {
  const db = getDb(), [intent] = await db.select().from(orders).where(eq(orders.id, intentId))
  if (!intent) return
  let order
  try { order = await queryOrder(intent.symbol, intent.clientOrderId) }
  catch (error) {
    if (error instanceof BinanceError && error.code === -2013) {
      if (intent.status !== 'CREATED') await db.update(orders).set({ status: 'UNKNOWN', lastError: 'A ordem ainda não foi encontrada. O sistema não reenviará uma ordem com resultado incerto.', updatedAt: new Date() }).where(eq(orders.id, intentId))
      return
    }
    throw error
  }
  if (new Decimal(order.executedQty).gt(0)) {
    const trades = await orderTrades(intent.symbol, String(order.orderId))
    for (const trade of trades) {
      if (String(trade.orderId) !== String(order.orderId)) continue
      const fillId = `${intent.symbol}:${trade.id}`
      await db.transaction(async tx => {
        await tx.execute(sql`SELECT symbol FROM positions WHERE experiment_id=${intent.experimentId} AND symbol=${intent.symbol} FOR UPDATE`)
        const [previous] = await tx.select({ id: fills.id }).from(fills).where(eq(fills.id, fillId))
        if (previous) return
        const [bucket] = await tx.select().from(positions).where(and(eq(positions.experimentId, intent.experimentId), eq(positions.symbol, intent.symbol)))
        if (!bucket) throw new Error('Reserva do experimento não encontrada.')
        const next = accountFill(bucket, { side: intent.side, price: trade.price, quantity: trade.qty, commission: trade.commission, commissionAsset: trade.commissionAsset, baseAsset: intent.symbol.replace(/USDT$/, '') })
        const pnl = intent.side === 'SELL' ? new Decimal(next.realizedPnl).minus(bucket.realizedPnl).toFixed(18) : null
        await tx.insert(fills).values({ id: fillId, orderId: intentId, symbol: intent.symbol, side: intent.side, time: trade.time, price: trade.price, quantity: trade.qty, quote: trade.quoteQty, commission: trade.commission, commissionAsset: trade.commissionAsset, pnl })
        await tx.update(positions).set(next).where(and(eq(positions.experimentId, intent.experimentId), eq(positions.symbol, intent.symbol)))
        if (new Decimal(trade.commission).gt(0) && !['USDT', intent.symbol.replace(/USDT$/, '')].includes(trade.commissionAsset)) {
          await tx.update(experiments).set({ status: 'blocked', reason: `Taxa em ${trade.commissionAsset}: reconcilie a reserva de taxas antes de retomar este experimento.` }).where(eq(experiments.id, intent.experimentId))
        }
      })
    }
    // A filled order is terminal only after every exchange fill has entered the ledger.
    const [accounted] = await db.select({ qty: sql<string>`coalesce(sum(${fills.quantity}),0)` }).from(fills).where(eq(fills.orderId, intentId))
    if (!new Decimal(accounted?.qty ?? 0).eq(order.executedQty)) {
      await db.update(orders).set({ status: 'UNKNOWN', lastError: 'Execução detectada; aguardando os negócios completos para reconciliar.', binanceOrderId: String(order.orderId), updatedAt: new Date() }).where(eq(orders.id, intentId))
      return
    }
  }
  await db.update(orders).set({ status: order.status, binanceOrderId: String(order.orderId), executedQty: order.executedQty, executedQuote: order.cummulativeQuoteQty, lastError: null, updatedAt: new Date() }).where(eq(orders.id, intentId))
}
export async function reconcilePending() {
  if (!demoCredentialsReady()) return
  await verifyAccount()
  const [config] = await getDb().select().from(settings).where(eq(settings.id, 'main'))
  const maySend = environmentAllowsTrading() && !!config?.tradingEnabled
  const pending = await getDb().select().from(orders).where(inArray(orders.status, PENDING_STATUSES)).limit(100)
  for (const intent of pending) {
    if (intent.status === 'CREATED') { if (maySend) await sendIntent(intent.id) }
    else await reconcileIntent(intent.id)
  }
}
function validateSymbol(info: ExchangeSymbol | undefined) {
  if (!info || info.status !== 'TRADING' || !info.isSpotTradingAllowed || !info.orderTypes.includes('MARKET')) throw new Error('O par está indisponível para ordens Spot a mercado na conta demo.')
  return info
}
export async function createIntent(input: { experimentId: string; symbol: string; side: 'BUY' | 'SELL'; dedupeKey: string; price: number; reason: string; source?: string }) {
  const db = getDb()
  await assertTradingEnabled()
  const [existing] = await db.select().from(orders).where(eq(orders.dedupeKey, input.dedupeKey))
  if (existing) return existing
  const [experiment] = await db.select().from(experiments).where(eq(experiments.id, input.experimentId))
  if (!experiment || !['active', 'paused', 'closing'].includes(experiment.status)) throw new Error('Este experimento não aceita operações.')
  if (input.side === 'BUY' && experiment.status !== 'active') throw new Error('Novas entradas estão pausadas neste experimento.')
  const [pending] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.experimentId, input.experimentId), eq(orders.symbol, input.symbol), inArray(orders.status, PENDING_STATUSES))).limit(1)
  if (pending) throw new Error('Esta moeda já possui uma ordem pendente de reconciliação neste experimento.')
  const [bucket] = await db.select().from(positions).where(and(eq(positions.experimentId, input.experimentId), eq(positions.symbol, input.symbol)))
  if (!bucket || !PORTFOLIO_SYMBOLS.includes(input.symbol)) throw new Error('Moeda sem reserva neste experimento.')
  const info = validateSymbol((await exchangeSymbols()).find(item => item.symbol === input.symbol))
  let quantity = '0', quoteAmount = '0'
  if (input.side === 'BUY') {
    if (new Decimal(bucket.quantity).gt(0)) throw new Error('O experimento já possui uma posição nesta moeda.')
    quoteAmount = new Decimal(bucket.cash).div('1.01').toDecimalPlaces(Math.min(info.quoteAssetPrecision, 8), Decimal.ROUND_DOWN).toFixed()
    quantity = new Decimal(quoteAmount).div(input.price).toFixed()
  } else quantity = bucket.quantity
  for (const filter of info.filters.filter(item => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(item.filterType))) {
    quantity = floorStep(quantity, filter.stepSize ?? '0')
    if (new Decimal(quantity).lt(filter.minQty ?? '0') || (new Decimal(filter.maxQty ?? '0').gt(0) && new Decimal(quantity).gt(filter.maxQty!))) throw new Error('Quantidade fora dos limites de lote da Binance.')
  }
  const notional = input.side === 'BUY' ? new Decimal(quoteAmount) : new Decimal(quantity).mul(input.price)
  if (!notional.gt(0) || !new Decimal(quantity).gt(0)) throw new Error('Saldo ou quantidade insuficiente para operar.')
  for (const filter of info.filters.filter(item => ['NOTIONAL', 'MIN_NOTIONAL'].includes(item.filterType))) {
    if ((filter.applyMinToMarket ?? filter.applyToMarket ?? true) && notional.lt(filter.minNotional ?? '0')) throw new Error(`Valor inferior ao mínimo do par (${filter.minNotional} USDT).`)
    if (filter.applyMaxToMarket && new Decimal(filter.maxNotional ?? '0').gt(0) && notional.gt(filter.maxNotional!)) throw new Error('Valor superior ao máximo permitido para este par.')
  }
  const id = randomUUID()
  const [intent] = await db.insert(orders).values({ id, experimentId: input.experimentId, symbol: input.symbol, side: input.side, clientOrderId: clientOrderId(input.experimentId, id), dedupeKey: input.dedupeKey, quantity, quoteAmount: input.side === 'BUY' && info.quoteOrderQtyMarketAllowed ? quoteAmount : '0', reason: input.reason, source: input.source ?? 'STRATEGY' }).onConflictDoNothing().returning()
  if (!intent) throw new Error('Esta operação já foi registrada.')
  await sendIntent(intent.id)
  const [updated] = await db.select().from(orders).where(eq(orders.id, intent.id))
  return updated!
}
export async function sendIntent(id: string) {
  const db = getDb(), [intent] = await db.select().from(orders).where(eq(orders.id, id))
  if (!intent || intent.status !== 'CREATED') return
  await assertTradingEnabled()
  const [claimed] = await db.update(orders).set({ status: 'SENDING', updatedAt: new Date() }).where(and(eq(orders.id, id), eq(orders.status, 'CREATED'))).returning({ id: orders.id })
  if (!claimed) return
  try {
    const result = await postOrder({ symbol: intent.symbol, side: intent.side, newClientOrderId: intent.clientOrderId, ...(intent.side === 'BUY' && new Decimal(intent.quoteAmount).gt(0) ? { quoteOrderQty: intent.quoteAmount } : { quantity: intent.quantity }) })
    await db.update(orders).set({ binanceOrderId: String(result.orderId), status: 'UNKNOWN', updatedAt: new Date() }).where(eq(orders.id, id))
    await reconcileIntent(id)
  } catch (error) {
    const definiteRejection = error instanceof BinanceError && !error.uncertain
    // A failure after POST may have happened during reconciliation; never convert a known order into a rejection.
    const [current] = await db.select({ binanceOrderId: orders.binanceOrderId }).from(orders).where(eq(orders.id, id))
    await db.update(orders).set({ status: definiteRejection && !current?.binanceOrderId ? 'REJECTED' : 'UNKNOWN', lastError: error instanceof Error ? error.message.slice(0, 600) : 'Falha de comunicação com a Binance.', updatedAt: new Date() }).where(eq(orders.id, id))
  }
}
