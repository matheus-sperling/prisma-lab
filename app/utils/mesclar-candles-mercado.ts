import type { Candle } from '#shared/types/lab'

export function mesclarCandlesMercado(historico: Candle[], aoVivo: Iterable<Candle>): Candle[] {
  if (!historico.length) return []

  const primeiroTempo = historico[0]!.abertoEm
  const candles = new Map(historico.map(candle => [candle.abertoEm, candle]))
  for (const candle of aoVivo) {
    if (candle.abertoEm < primeiroTempo) continue
    const atual = candles.get(candle.abertoEm)
    // O volume só cresce enquanto o candle está aberto: um retrato mais antigo não substitui um mais novo.
    if (!atual || candle.volume >= atual.volume) candles.set(candle.abertoEm, candle)
  }
  return [...candles.values()].sort((a, b) => a.abertoEm - b.abertoEm).slice(-1000)
}
