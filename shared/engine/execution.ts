import Decimal from 'decimal.js'

export interface Bucket { cash: string; quantity: string; costBasis: string; realizedPnl: string }
export interface ExecutedFill { side: 'BUY' | 'SELL'; price: string; quantity: string; commission: string; commissionAsset: string; baseAsset: string }
export function accountFill(bucket: Bucket, fill: ExecutedFill): Bucket {
  let cash = new Decimal(bucket.cash), quantity = new Decimal(bucket.quantity), basis = new Decimal(bucket.costBasis), realized = new Decimal(bucket.realizedPnl)
  const qty = new Decimal(fill.quantity), quote = qty.mul(fill.price), fee = new Decimal(fill.commission)
  if (fill.side === 'BUY') {
    const quoteFee = fill.commissionAsset === 'USDT' ? fee : new Decimal(0)
    cash = cash.minus(quote).minus(quoteFee)
    quantity = quantity.plus(qty).minus(fill.commissionAsset === fill.baseAsset ? fee : 0)
    basis = basis.plus(quote).plus(quoteFee)
  } else {
    const baseFee = fill.commissionAsset === fill.baseAsset ? fee : new Decimal(0), removed = qty.plus(baseFee)
    if (removed.gt(quantity.plus('0.000000000000000001'))) throw new Error('A venda excede a posição deste experimento.')
    const releasedBasis = quantity.gt(0) ? basis.mul(removed).div(quantity) : new Decimal(0)
    const proceeds = quote.minus(fill.commissionAsset === 'USDT' ? fee : 0)
    cash = cash.plus(proceeds); quantity = Decimal.max(0, quantity.minus(removed)); basis = Decimal.max(0, basis.minus(releasedBasis)); realized = realized.plus(proceeds).minus(releasedBasis)
  }
  if (cash.lt('-0.000001')) throw new Error('A execução excede o caixa reservado para este experimento.')
  return { cash: Decimal.max(0, cash).toFixed(18), quantity: quantity.toFixed(18), costBasis: basis.toFixed(18), realizedPnl: realized.toFixed(18) }
}
export function floorStep(quantity: Decimal.Value, step: Decimal.Value): string {
  const value = new Decimal(quantity), size = new Decimal(step)
  return size.gt(0) ? value.div(size).floor().mul(size).toFixed() : value.toFixed()
}
export function clientOrderId(experimentId: string, intentId: string): string { return `tcc_${experimentId.replaceAll('-', '').slice(0, 8)}_${intentId.replaceAll('-', '').slice(0, 20)}` }
