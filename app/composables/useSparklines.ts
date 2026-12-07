// Minigráfico de 24 h de uma moeda para a landing: 24 fechamentos de hora da API pública da Binance,
// buscados uma vez por par e guardados. Sem resposta, o par fica sem gráfico (nunca um inventado).

const SPARKLINE_HOURS = 24
/** Depois deste tempo o gráfico guardado é buscado de novo. */
const SPARKLINE_MAX_AGE_MS = 5 * 60 * 1000

export function useSparklines() {
  const sparklines = shallowRef<ReadonlyMap<string, number[]>>(new Map())
  const fetchedTimes = new Map<string, number>()

  async function loadSparkline(symbol: string) {
    const fetchedTime = fetchedTimes.get(symbol)
    if (fetchedTime && Date.now() - fetchedTime < SPARKLINE_MAX_AGE_MS) return
    fetchedTimes.set(symbol, Date.now())
    try {
      const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1h&limit=${SPARKLINE_HOURS}`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const candles: unknown = await response.json()
      // Campo 4 de cada candle é o fechamento, no protocolo da Binance.
      const closes = Array.isArray(candles) ? candles.map(candle => Number(Array.isArray(candle) ? candle[4] : Number.NaN)) : []
      if (closes.length < 2 || closes.some(close => !Number.isFinite(close))) throw new Error('candles inválidos')
      sparklines.value = new Map([...sparklines.value, [symbol, closes]])
    }
    catch {
      // Tenta de novo no próximo cursor em cima do raio.
      fetchedTimes.delete(symbol)
    }
  }

  return { sparklines, loadSparkline }
}
