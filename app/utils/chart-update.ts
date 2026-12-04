import type { Candle } from '#shared/types/lab'

/**
 * O candle aberto mudou e nada mais: mesma quantidade, mesmo começo e mesmo último horário. Nesse
 * caso o gráfico troca só os dados das séries, sem refazer eixos e grades.
 */
export function isLastCandleUpdate(previous: Candle[], next: Candle[]): boolean {
  if (previous === next || !previous.length || previous.length !== next.length) return false
  return previous[0]!.openTime === next[0]!.openTime && previous.at(-1)!.openTime === next.at(-1)!.openTime
}
