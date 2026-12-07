// Cotação ao vivo de um par só, direto do fluxo público da Binance, para a landing (que não tem
// sessão nem o estado do laboratório). Sem conexão, `ticker` fica null: nunca aparece valor inventado.

export interface LiveTicker { price: number; changePercent: number }

const MAX_RECONNECT_MS = 30000

export function useLiveTicker(symbol: string) {
  const ticker = shallowRef<LiveTicker | null>(null)
  let connection: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let failureCount = 0
  let isActive = false

  function connect() {
    if (!import.meta.client || !isActive) return
    // Nome do fluxo e campos da mensagem seguem o protocolo da Binance (c = último preço, o = abertura de 24 h).
    const socket = new WebSocket(`wss://stream.binance.com:443/ws/${symbol.toLowerCase()}@miniTicker`)
    connection = socket
    socket.onopen = () => { failureCount = 0 }
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        const price = Number(data.c)
        const open = Number(data.o)
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(open) || open <= 0) return
        ticker.value = { price, changePercent: (price - open) / open * 100 }
      }
      catch { /* Mensagem malformada é ignorada. */ }
    }
    socket.onclose = () => {
      if (connection !== socket || !isActive) return
      ticker.value = null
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
    const socket = connection
    connection = null
    socket?.close()
  }

  onBeforeUnmount(stop)
  return { ticker, start, stop }
}
