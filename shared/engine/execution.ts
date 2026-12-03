import Decimal from 'decimal.js'

export interface ExperimentBalance { cash: string; quantity: string; costBasis: string; realizedPnl: string }
export interface ExecutedFill { side: 'BUY' | 'SELL'; price: string; quantity: string; commission: string; commissionAsset: string; baseAsset: string }
export function applyFill(balance: ExperimentBalance, fill: ExecutedFill): ExperimentBalance {
  let cash = new Decimal(balance.cash), quantity = new Decimal(balance.quantity), cost = new Decimal(balance.costBasis), realized = new Decimal(balance.realizedPnl)
  const fillQuantity = new Decimal(fill.quantity), value = fillQuantity.mul(fill.price), fee = new Decimal(fill.commission)
  if (fill.side === 'BUY') {
    const quoteFee = fill.commissionAsset === 'USDT' ? fee : new Decimal(0)
    cash = cash.minus(value).minus(quoteFee)
    quantity = quantity.plus(fillQuantity).minus(fill.commissionAsset === fill.baseAsset ? fee : 0)
    cost = cost.plus(value).plus(quoteFee)
  } else {
    const baseFee = fill.commissionAsset === fill.baseAsset ? fee : new Decimal(0), removedQuantity = fillQuantity.plus(baseFee)
    if (removedQuantity.gt(quantity.plus('0.000000000000000001'))) throw new Error('A venda excede a posição deste experimento.')
    const releasedCost = quantity.gt(0) ? cost.mul(removedQuantity).div(quantity) : new Decimal(0)
    const proceeds = value.minus(fill.commissionAsset === 'USDT' ? fee : 0)
    cash = cash.plus(proceeds); quantity = Decimal.max(0, quantity.minus(removedQuantity)); cost = Decimal.max(0, cost.minus(releasedCost)); realized = realized.plus(proceeds).minus(releasedCost)
  }
  if (cash.lt('-0.000001')) throw new Error('A execução excede o caixa reservado para este experimento.')
  return { cash: Decimal.max(0, cash).toFixed(18), quantity: quantity.toFixed(18), costBasis: cost.toFixed(18), realizedPnl: realized.toFixed(18) }
}
export function roundToStep(quantity: Decimal.Value, step: Decimal.Value): string {
  const value = new Decimal(quantity), size = new Decimal(step)
  return size.gt(0) ? value.div(size).floor().mul(size).toFixed() : value.toFixed()
}
export function composeClientOrderId(experimentId: string, intentId: string): string { return `lab_${experimentId.replaceAll('-', '').slice(0, 8)}_${intentId.replaceAll('-', '').slice(0, 20)}` }
