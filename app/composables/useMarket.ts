import type { Candle, Interval, MarketTicker } from '#shared/types/lab'
import { PORTFOLIO_SYMBOLS, isPortfolioSymbol } from '#shared/data/portfolio'
import { mergeMarketCandles } from '../utils/merge-market-candles'

const HISTORY_LIMIT = 400
const pendingCandles = new Map<number, Candle>()
let socket: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let renewalTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0, failures = 0, active = false, historyRequest = 0

export function useMarket() {
  const symbol = useState('market-symbol', () => 'BTCUSDT')
  const interval = useState<Interval>('market-interval', () => '1h')
  const quotes = useState<Record<string, MarketTicker>>('market-quotes', () => ({}))
  const candles = useState<Candle[]>('market-candles', () => [])
  const status = useState<'connecting' | 'live' | 'reconnecting' | 'offline'>('market-status', () => 'connecting')
  const lastMessage = useState('market-last', () => 0)
  const loading = useState('market-loading', () => true)
  const error = useState<string | null>('market-error', () => null)
  const book = useState('market-book', () => ({ bid: 0, ask: 0 }))
  async function history() {
    const requestId = ++historyRequest
    loading.value = true
    error.value = null
    const latest = candles.value.at(-1)
    if (latest) pendingCandles.set(latest.openTime, latest)
    try {
      const { candles: rows } = await $fetch<{ candles: Candle[] }>('/api/market/candles', {
        query: { symbol: symbol.value, interval: interval.value, limit: HISTORY_LIMIT },
        retryDelay: 500,
      })
      if (requestId !== historyRequest) return
      if (!rows.length) throw new Error('Histórico vazio')
      candles.value = mergeMarketCandles(rows, pendingCandles.values())
      pendingCandles.clear()
    } catch {
      if (requestId === historyRequest) error.value = 'O histórico de candles da Binance está indisponível.'
    }
    finally { if (requestId === historyRequest) loading.value = false }
  }
  async function initialQuotes() {
    try { const data = await $fetch<{ tickers: MarketTicker[] }>('/api/market/tickers'); for (const quote of data.tickers) if (!quotes.value[quote.symbol]) quotes.value[quote.symbol] = quote }
    catch { /* The live feed may still succeed; the chart exposes its own connectivity state. */ }
  }
  function connect(refreshHistory = false) {
    if (!import.meta.client || !active) return
    const current = ++generation
    clearTimeout(reconnectTimer); clearTimeout(renewalTimer)
    socket?.close()
    const streams = [...PORTFOLIO_SYMBOLS.map(item => `${item.toLowerCase()}@miniTicker`), `${symbol.value.toLowerCase()}@kline_${interval.value}`, `${symbol.value.toLowerCase()}@bookTicker`]
    status.value = failures ? 'reconnecting' : 'connecting'
    socket = new WebSocket(`wss://stream.binance.com:443/stream?streams=${streams.join('/')}`)
    socket.onopen = () => {
      if (current !== generation) return
      failures = 0
      status.value = 'live'
      if ((refreshHistory || error.value) && !loading.value) void history()
      renewalTimer = setTimeout(() => connect(true), 23 * 3600000)
    }
    socket.onmessage = event => {
      if (current !== generation) return
      try {
        const payload = JSON.parse(event.data), data = payload.data ?? payload
        lastMessage.value = Date.now()
        if (data.e === '24hrMiniTicker' && isPortfolioSymbol(data.s)) quotes.value[data.s] = { symbol: data.s, price: Number(data.c), changePct: Number(data.o) ? (Number(data.c) / Number(data.o) - 1) * 100 : 0, high: Number(data.h), low: Number(data.l), volume: Number(data.v), quoteVolume: Number(data.q) }
        if (data.s === symbol.value && data.b !== undefined && data.a !== undefined) book.value = { bid: Number(data.b), ask: Number(data.a) }
        if (data.e === 'kline' && data.s === symbol.value && data.k.i === interval.value) {
          const k = data.k, candle: Candle = { openTime: k.t, closeTime: k.T, open: Number(k.o), high: Number(k.h), low: Number(k.l), close: Number(k.c), volume: Number(k.v), quoteVolume: Number(k.q) }
          if (!Object.values(candle).every(Number.isFinite)) return
          const rows = candles.value
          if (loading.value || !rows.length) {
            const previous = pendingCandles.get(candle.openTime)
            if (!previous || candle.volume >= previous.volume) pendingCandles.set(candle.openTime, candle)
            if (pendingCandles.size > HISTORY_LIMIT) pendingCandles.delete(pendingCandles.keys().next().value!)
          }
          // Leave the chart empty until the first historical request succeeds.
          const last = rows.at(-1)
          if (!last) return
          if (last.openTime === candle.openTime && candle.volume >= last.volume) candles.value = [...rows.slice(0, -1), candle]
          else if (candle.openTime > last.openTime) candles.value = [...rows.slice(-999), candle]
        }
      } catch { /* Ignore malformed messages; never replace market prices with invented values. */ }
    }
    socket.onerror = () => { if (current === generation) status.value = 'offline' }
    socket.onclose = () => { if (current !== generation || !active) return; status.value = 'reconnecting'; failures++; reconnectTimer = setTimeout(() => connect(true), Math.min(30000, 1000 * 2 ** Math.min(failures, 5))) }
  }
  function start() { if (active) return; active = true; void initialQuotes(); void history(); connect() }
  function stop() {
    active = false
    generation++
    historyRequest++
    pendingCandles.clear()
    clearTimeout(reconnectTimer)
    clearTimeout(renewalTimer)
    socket?.close()
    socket = null
  }
  function select(nextSymbol: string, nextInterval: Interval = interval.value) {
    if (!isPortfolioSymbol(nextSymbol) || (symbol.value === nextSymbol && interval.value === nextInterval)) return
    symbol.value = nextSymbol
    interval.value = nextInterval
    candles.value = []
    pendingCandles.clear()
    book.value = { bid: 0, ask: 0 }
    void history()
    connect()
  }
  return { symbol, interval, quotes, candles, status, lastMessage, loading, error, book, start, stop, select, history }
}
