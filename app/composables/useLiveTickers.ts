// Cotações ao vivo de alguns pares, direto do fluxo público da Binance (um fluxo combinado só), para a
// landing (que não tem sessão nem o estado do laboratório). Par sem cotação fica fora do mapa: nunca
// aparece valor inventado. As mensagens chegam juntas no mapa no máximo a cada COMMIT_MS, para a
// página não redesenhar a cada uma.

export interface LiveTicker { price: number; changePercent: number }

const MAX_RECONNECT_MS = 30000
const COMMIT_MS = 500

export function useLiveTickers(symbols: readonly string[]) {
  const tickers = shallowRef<ReadonlyMap<string, LiveTicker>>(new Map())
  let pending = new Map<string, LiveTicker>()
  let connection: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let commitTimer: ReturnType<typeof setTimeout> | undefined
  let failureCount = 0
  let isActive = false

  function commit() {
    commitTimer = undefined
    if (!pending.size) return
    tickers.value = new Map([...tickers.value, ...pending])
    pending = new Map()
  }

  function toTicker(price: number, open: number): LiveTicker | null {
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(open) || open <= 0) return null
    return { price, changePercent: (price - open) / open * 100 }
  }

  /**
   * O fluxo só manda um par quando o preço dele muda: os pares quietos demorariam a aparecer. Com o
   * fluxo aberto, uma leitura única da API pública preenche quem ainda não chegou por ele (o fluxo
   * é mais novo e vence). Falhou, os pares esperam o fluxo.
   */
  async function seed(socket: WebSocket) {
    try {
      const response = await fetch(`https://api.binance.com/api/v3/ticker/24hr?type=MINI&symbols=${encodeURIComponent(JSON.stringify(symbols))}`)
      if (!response.ok || connection !== socket) return
      const items: unknown = await response.json()
      if (!Array.isArray(items) || connection !== socket) return
      for (const item of items) {
        const ticker = toTicker(Number(item?.lastPrice), Number(item?.openPrice))
        if (typeof item?.symbol !== 'string' || !ticker || pending.has(item.symbol) || tickers.value.has(item.symbol)) continue
        pending.set(item.symbol, ticker)
      }
      commitTimer ??= setTimeout(commit, 0)
    }
    catch { /* Sem a leitura inicial, os pares esperam o fluxo. */ }
  }

  function connect() {
    if (!import.meta.client || !isActive) return
    // Nome do fluxo e campos da mensagem seguem o protocolo da Binance (s = par, c = último preço, o = abertura de 24 h).
    const streams = symbols.map(symbol => `${symbol.toLowerCase()}@miniTicker`).join('/')
    const socket = new WebSocket(`wss://stream.binance.com:443/stream?streams=${streams}`)
    connection = socket
    socket.onopen = () => {
      failureCount = 0
      void seed(socket)
    }
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data).data
        const ticker = toTicker(Number(data.c), Number(data.o))
        if (typeof data.s !== 'string' || !ticker) return
        pending.set(data.s, ticker)
        commitTimer ??= setTimeout(commit, COMMIT_MS)
      }
      catch { /* Mensagem malformada é ignorada. */ }
    }
    socket.onclose = () => {
      if (connection !== socket || !isActive) return
      clearTimeout(commitTimer)
      commitTimer = undefined
      pending = new Map()
      tickers.value = new Map()
      failureCount++
      reconnectTimer = setTimeout(connect, Math.min(MAX_RECONNECT_MS, 1000 * 2 ** Math.min(failureCount, 5)))
    }
  }

  function start() {
    if (isActive) return
    isActive = true
    connect()
  }

  function stop() {
    isActive = false
    clearTimeout(reconnectTimer)
    clearTimeout(commitTimer)
    commitTimer = undefined
    pending = new Map()
    const socket = connection
    connection = null
    socket?.close()
  }

  onBeforeUnmount(stop)
  return { tickers, start, stop }
}
