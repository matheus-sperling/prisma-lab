import type { Candle, Interval, MarketTicker } from '#shared/types/lab'
import { PORTFOLIO_SYMBOLS, isPortfolioSymbol } from '#shared/data/portfolio'
import { mergeMarketCandles } from '../utils/merge-market-candles'
import { addMarketMessage, applyCandleUpdates, composeMarketBatch, hasMarketBatch } from '../utils/market-batch'

export type MarketStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected'

const HISTORY_LIMIT = 400
const pendingCandles = new Map<number, Candle>()
let connection: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let renewTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0, failureCount = 0, isActive = false, historyRequestId = 0
// As mensagens chegam às dezenas por segundo: ficam num lote e entram na tela juntas, no máximo a
// cada FLUSH_MS. Com a aba oculta o lote só acumula (guardando o último valor de cada coisa) e é
// aplicado quando ela volta.
const FLUSH_MS = 200
let batch = composeMarketBatch()
let flushTimer: ReturnType<typeof setTimeout> | undefined
let flushBatch: (() => void) | undefined
function handleVisibilityChange() { if (!document.hidden) flushBatch?.() }

export function useMarket() {
  const symbol = useState('market-symbol', () => 'BTCUSDT')
  const interval = useState<Interval>('market-interval', () => '1h')
  // shallowRef: as escritas sempre trocam o objeto inteiro, sem tornar cada cotação reativa.
  const tickers = useState<Record<string, MarketTicker>>('market-tickers', () => shallowRef({}))
  const candles = useState<Candle[]>('market-candles', () => shallowRef([]))
  const status = useState<MarketStatus>('market-status', () => 'connecting')
  const lastMessageAt = useState('market-last-message', () => 0)
  const isLoading = useState('market-loading', () => true)
  const error = useState<string | null>('market-error', () => null)
  const book = useState('market-book', () => ({ bid: 0, ask: 0 }))
  async function loadHistory() {
    const requestId = ++historyRequestId
    isLoading.value = true
    error.value = null
    const latest = candles.value.at(-1)
    if (latest) pendingCandles.set(latest.openTime, latest)
    try {
      const { candles: rows } = await $fetch<{ candles: Candle[] }>('/api/market/candles', {
        query: { symbol: symbol.value, interval: interval.value, limit: HISTORY_LIMIT },
        retryDelay: 500,
      })
      if (requestId !== historyRequestId) return
      if (!rows.length) throw new Error('Histórico vazio')
      candles.value = mergeMarketCandles(rows, pendingCandles.values())
      pendingCandles.clear()
    } catch {
      if (requestId === historyRequestId) error.value = 'O histórico de candles da Binance está indisponível.'
    }
    finally { if (requestId === historyRequestId) isLoading.value = false }
  }
  async function loadInitialTickers() {
    try { const data = await $fetch<{ tickers: MarketTicker[] }>('/api/market/tickers'); const missing = data.tickers.filter(ticker => !tickers.value[ticker.symbol]); if (missing.length) tickers.value = { ...Object.fromEntries(missing.map(ticker => [ticker.symbol, ticker])), ...tickers.value } }
    catch { /* A transmissão ao vivo ainda pode funcionar; o gráfico mostra o próprio estado de conexão. */ }
  }
  function connect(shouldReloadHistory = false) {
    if (!import.meta.client || !isActive) return
    const current = ++generation
    clearTimeout(reconnectTimer); clearTimeout(renewTimer)
    connection?.close()
    // Nomes dos fluxos e campos das mensagens seguem o protocolo da Binance.
    const streams = [...PORTFOLIO_SYMBOLS.map(item => `${item.toLowerCase()}@miniTicker`), `${symbol.value.toLowerCase()}@kline_${interval.value}`, `${symbol.value.toLowerCase()}@bookTicker`]
    status.value = failureCount ? 'reconnecting' : 'connecting'
    connection = new WebSocket(`wss://stream.binance.com:443/stream?streams=${streams.join('/')}`)
    connection.onopen = () => {
      if (current !== generation) return
      failureCount = 0
      status.value = 'live'
      if ((shouldReloadHistory || error.value) && !isLoading.value) void loadHistory()
      renewTimer = setTimeout(() => connect(true), 23 * 3600000)
    }
    connection.onmessage = event => {
      if (current !== generation) return
      try {
        const packet = JSON.parse(event.data), data = packet.data ?? packet
        const candle = addMarketMessage(batch, data, { symbol: symbol.value, interval: interval.value, isTracked: isPortfolioSymbol }, Date.now())
        // Enquanto o histórico carrega, o candle ao vivo fica guardado para entrar junto com ele.
        if (candle && (isLoading.value || !candles.value.length)) {
          const previous = pendingCandles.get(candle.openTime)
          if (!previous || candle.volume >= previous.volume) pendingCandles.set(candle.openTime, candle)
          if (pendingCandles.size > HISTORY_LIMIT) pendingCandles.delete(pendingCandles.keys().next().value!)
        }
        scheduleFlush()
      } catch { /* Mensagem malformada é ignorada; preço de mercado nunca é substituído por valor inventado. */ }
    }
    connection.onerror = () => { if (current === generation) status.value = 'disconnected' }
    connection.onclose = () => { if (current !== generation || !isActive) return; status.value = 'reconnecting'; failureCount++; reconnectTimer = setTimeout(() => connect(true), Math.min(30000, 1000 * 2 ** Math.min(failureCount, 5))) }
  }
  function flush() {
    clearTimeout(flushTimer)
    flushTimer = undefined
    if (!hasMarketBatch(batch)) return
    const current = batch
    batch = composeMarketBatch()
    if (Object.keys(current.tickers).length) tickers.value = { ...tickers.value, ...current.tickers }
    if (current.book) book.value = current.book
    if (current.candles.length) {
      const next = applyCandleUpdates(candles.value, current.candles)
      if (next !== candles.value) candles.value = next
    }
    lastMessageAt.value = current.lastMessageAt
  }
  function scheduleFlush() {
    if (flushTimer || document.hidden) return
    flushTimer = setTimeout(flush, FLUSH_MS)
  }
  function start() { if (isActive) return; isActive = true; flushBatch = flush; document.addEventListener('visibilitychange', handleVisibilityChange); void loadInitialTickers(); void loadHistory(); connect() }
  function stop() {
    isActive = false
    generation++
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    clearTimeout(flushTimer)
    flushTimer = undefined
    batch = composeMarketBatch()
    historyRequestId++
    pendingCandles.clear()
    clearTimeout(reconnectTimer)
    clearTimeout(renewTimer)
    connection?.close()
    connection = null
  }
  function select(nextSymbol: string, nextInterval: Interval = interval.value) {
    if (!isPortfolioSymbol(nextSymbol) || (symbol.value === nextSymbol && interval.value === nextInterval)) return
    symbol.value = nextSymbol
    interval.value = nextInterval
    // Candle e livro de ofertas do par anterior que ainda estão no lote não valem para o novo.
    batch.candles = []
    batch.book = null
    candles.value = []
    pendingCandles.clear()
    book.value = { bid: 0, ask: 0 }
    void loadHistory()
    connect()
  }
  return { symbol, interval, tickers, candles, status, lastMessageAt, isLoading, error, book, start, stop, select, loadHistory }
}
