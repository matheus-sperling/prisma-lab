// Feed público da Binance (klines de 1 min + negócios aggTrade do BTC/USDT) para a Lente do Presente
// na parada #teste da landing. Sem chave de API e sem expor resultados do laboratório: quando a rede
// falha ou ainda conecta, mantém a geometria determinística com isLiveConnected: false (nunca inventa cotação).
import {
  TEST_HISTORY_BARS,
  TEST_TICK_SAMPLES,
  composeFallbackTestMarket,
  type TestLiveMarketSnapshot,
} from '~/utils/prism-scene/stage-ascii'
import {
  applyLiveKlineUpdate,
  applyLiveTradeUpdate,
  composeSeededTestMarket,
  markTestMarketDisconnected,
  parseBinanceAggTrade,
  parseBinanceStreamKline,
} from '~/utils/live-test-market'

const SYMBOL = 'BTCUSDT'
const STREAM_SYMBOL = SYMBOL.toLowerCase()
const MAX_RECONNECT_MS = 30_000
const COMMIT_MS = 220

export function useLiveTestMarket() {
  const snapshot = shallowRef<TestLiveMarketSnapshot>(composeFallbackTestMarket())
  let pending: TestLiveMarketSnapshot | null = null
  let isSeeded = false
  let connection: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let seedRetryTimer: ReturnType<typeof setTimeout> | undefined
  let commitTimer: ReturnType<typeof setTimeout> | undefined
  let failureCount = 0
  let seedFailureCount = 0
  let isActive = false

  function scheduleSeedRetry(socket: WebSocket) {
    if (connection !== socket || !isActive || isSeeded) return
    seedFailureCount++
    clearTimeout(seedRetryTimer)
    seedRetryTimer = setTimeout(() => {
      seedRetryTimer = undefined
      void seed(socket)
    }, Math.min(MAX_RECONNECT_MS, 1500 * 2 ** Math.min(seedFailureCount - 1, 4)))
  }

  function commit() {
    commitTimer = undefined
    if (!pending) return
    snapshot.value = pending
    pending = null
  }

  function scheduleCommit(next: TestLiveMarketSnapshot) {
    pending = next
    commitTimer ??= setTimeout(commit, COMMIT_MS)
  }

  async function seed(socket: WebSocket) {
    try {
      const klinesUrl = `https://api.binance.com/api/v3/klines?symbol=${SYMBOL}&interval=1m&limit=${TEST_HISTORY_BARS + 1}`
      const tradesUrl = `https://api.binance.com/api/v3/aggTrades?symbol=${SYMBOL}&limit=${TEST_TICK_SAMPLES}`
      const [klinesResult, tradesResult] = await Promise.allSettled([
        fetch(klinesUrl).then(response => (response.ok ? response.json() : null)),
        fetch(tradesUrl).then(response => (response.ok ? response.json() : null)),
      ])
      if (connection !== socket || !isActive) return
      const rawKlines = klinesResult.status === 'fulfilled' ? klinesResult.value : null
      const rawTrades = tradesResult.status === 'fulfilled' ? tradesResult.value : null
      const seeded = composeSeededTestMarket(rawKlines, rawTrades, Date.now())
      if (!seeded) {
        scheduleSeedRetry(socket)
        return
      }
      isSeeded = true
      seedFailureCount = 0
      clearTimeout(seedRetryTimer)
      seedRetryTimer = undefined
      pending = null
      clearTimeout(commitTimer)
      commitTimer = undefined
      snapshot.value = seeded
    }
    catch {
      scheduleSeedRetry(socket)
    }
  }

  function connect() {
    if (!import.meta.client || !isActive) return
    isSeeded = false
    seedFailureCount = 0
    clearTimeout(seedRetryTimer)
    seedRetryTimer = undefined
    const streams = `${STREAM_SYMBOL}@kline_1m/${STREAM_SYMBOL}@aggTrade`
    const socket = new WebSocket(`wss://stream.binance.com:443/stream?streams=${streams}`)
    connection = socket

    socket.onopen = () => {
      failureCount = 0
      void seed(socket)
    }

    socket.onmessage = (event) => {
      if (connection !== socket || !isSeeded) return
      try {
        const data = JSON.parse(event.data).data
        const base = pending ?? snapshot.value
        const klineUpdate = parseBinanceStreamKline(data)
        if (klineUpdate) {
          scheduleCommit(applyLiveKlineUpdate(base, klineUpdate, Date.now()))
          return
        }
        const tradeUpdate = parseBinanceAggTrade(data)
        if (tradeUpdate) {
          scheduleCommit(applyLiveTradeUpdate(base, tradeUpdate, Date.now()))
        }
      }
      catch { /* Mensagem malformada é ignorada. */ }
    }

    socket.onclose = () => {
      if (connection !== socket || !isActive) return
      clearTimeout(commitTimer)
      clearTimeout(seedRetryTimer)
      commitTimer = undefined
      seedRetryTimer = undefined
      pending = null
      isSeeded = false
      // Ao perder a conexão, volta para desconectado para não exibir cotação congelada como ao vivo.
      snapshot.value = markTestMarketDisconnected(snapshot.value)
      failureCount++
      reconnectTimer = setTimeout(connect, Math.min(MAX_RECONNECT_MS, 1000 * 2 ** Math.min(failureCount, 5)))
    }
  }

  function start() {
    if (isActive) return
    isActive = true
    failureCount = 0
    connect()
  }

  function stop() {
    isActive = false
    isSeeded = false
    seedFailureCount = 0
    clearTimeout(reconnectTimer)
    clearTimeout(seedRetryTimer)
    clearTimeout(commitTimer)
    reconnectTimer = undefined
    seedRetryTimer = undefined
    commitTimer = undefined
    pending = null
    const socket = connection
    connection = null
    socket?.close()
    // Desconecta o snapshot ao sair de #teste para não reapresentar preço antigo ao voltar.
    snapshot.value = markTestMarketDisconnected(snapshot.value)
  }

  onBeforeUnmount(stop)
  return { snapshot: readonly(snapshot), start, stop }
}
