// Candles de hora em hora das últimas 24 h de cada moeda, da API pública da Binance, para a landing:
// eles correm pelos raios do espectro e desenham o minigráfico do cartão. Buscados por par e
// guardados; sem resposta, o par fica sem candles (nunca inventados).

export interface HourlyCandle { open: number; close: number }

const CANDLE_HOURS = 24
/** Depois deste tempo os candles guardados são buscados de novo. */
const CANDLES_MAX_AGE_MS = 5 * 60 * 1000

export function useHourlyCandles() {
  const candles = shallowRef<ReadonlyMap<string, HourlyCandle[]>>(new Map())
  const fetchedTimes = new Map<string, number>()

  async function fetchCandles(symbol: string): Promise<[string, HourlyCandle[]] | null> {
    const fetchedTime = fetchedTimes.get(symbol)
    if (fetchedTime && Date.now() - fetchedTime < CANDLES_MAX_AGE_MS) return null
    fetchedTimes.set(symbol, Date.now())
    try {
      const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1h&limit=${CANDLE_HOURS}`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const items: unknown = await response.json()
      // Campos 1 e 4 de cada candle são a abertura e o fechamento, no protocolo da Binance.
      const series = Array.isArray(items) ? items.map(item => ({ open: Number(Array.isArray(item) ? item[1] : Number.NaN), close: Number(Array.isArray(item) ? item[4] : Number.NaN) })) : []
      if (series.length < 2 || series.some(candle => !(candle.open > 0) || !(candle.close > 0))) throw new Error('candles inválidos')
      return [symbol, series]
    }
    catch {
      // Tenta de novo na próxima vez.
      fetchedTimes.delete(symbol)
      return null
    }
  }

  /** Busca os pares que faltam (ou envelheceram) de uma vez e entrega todos juntos no mapa. */
  async function loadCandles(symbols: readonly string[]) {
    const results = (await Promise.all(symbols.map(fetchCandles))).filter(result => result !== null)
    if (results.length) candles.value = new Map([...candles.value, ...results])
  }

  return { candles, loadCandles }
}
