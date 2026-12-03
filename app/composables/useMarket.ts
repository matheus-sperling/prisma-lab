import type { Candle, Interval, MarketTicker } from '#shared/types/lab'
import { PORTFOLIO_SYMBOLS, isPortfolioSymbol } from '#shared/data/portfolio'
import { mergeMarketCandles } from '../utils/merge-market-candles'

export type MarketStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected'

const HISTORY_LIMIT = 400
const pendingCandles = new Map<number, Candle>()
let connection: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let renewTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0, failureCount = 0, isActive = false, historyRequestId = 0

export function useMarket() {
  const symbol = useState('market-symbol', () => 'BTCUSDT')
  const interval = useState<Interval>('market-interval', () => '1h')
  const tickers = useState<Record<string, MarketTicker>>('market-tickers', () => ({}))
  const candles = useState<Candle[]>('market-candles', () => [])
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
    try { const data = await $fetch<{ tickers: MarketTicker[] }>('/api/market/tickers'); for (const ticker of data.tickers) if (!tickers.value[ticker.symbol]) tickers.value[ticker.symbol] = ticker }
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
        lastMessageAt.value = Date.now()
        if (data.e === '24hrMiniTicker' && isPortfolioSymbol(data.s)) tickers.value[data.s] = { symbol: data.s, price: Number(data.c), changePercent: Number(data.o) ? (Number(data.c) / Number(data.o) - 1) * 100 : 0, high: Number(data.h), low: Number(data.l), volume: Number(data.v), quoteVolume: Number(data.q) }
        if (data.s === symbol.value && data.b !== undefined && data.a !== undefined) book.value = { bid: Number(data.b), ask: Number(data.a) }
        if (data.e === 'kline' && data.s === symbol.value && data.k.i === interval.value) {
          const k = data.k, candle: Candle = { openTime: k.t, closeTime: k.T, open: Number(k.o), high: Number(k.h), low: Number(k.l), close: Number(k.c), volume: Number(k.v), quoteVolume: Number(k.q) }
          if (!Object.values(candle).every(Number.isFinite)) return
          const rows = candles.value
          if (isLoading.value || !rows.length) {
            const previous = pendingCandles.get(candle.openTime)
            if (!previous || candle.volume >= previous.volume) pendingCandles.set(candle.openTime, candle)
            if (pendingCandles.size > HISTORY_LIMIT) pendingCandles.delete(pendingCandles.keys().next().value!)
          }
          // O gráfico fica vazio até a primeira busca do histórico dar certo.
          const last = rows.at(-1)
          if (!last) return
          if (last.openTime === candle.openTime && candle.volume >= last.volume) candles.value = [...rows.slice(0, -1), candle]
          else if (candle.openTime > last.openTime) candles.value = [...rows.slice(-999), candle]
        }
      } catch { /* Mensagem malformada é ignorada; preço de mercado nunca é substituído por valor inventado. */ }
    }
    connection.onerror = () => { if (current === generation) status.value = 'disconnected' }
    connection.onclose = () => { if (current !== generation || !isActive) return; status.value = 'reconnecting'; failureCount++; reconnectTimer = setTimeout(() => connect(true), Math.min(30000, 1000 * 2 ** Math.min(failureCount, 5))) }
  }
  function start() { if (isActive) return; isActive = true; void loadInitialTickers(); void loadHistory(); connect() }
  function stop() {
    isActive = false
    generation++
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
    candles.value = []
    pendingCandles.clear()
    book.value = { bid: 0, ask: 0 }
    void loadHistory()
    connect()
  }
  return { symbol, interval, tickers, candles, status, lastMessageAt, isLoading, error, book, start, stop, select, loadHistory }
}
