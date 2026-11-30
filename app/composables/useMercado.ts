import type { Candle, Intervalo, CotacaoMercado } from '#shared/types/lab'
import { SIMBOLOS_CARTEIRA, ehSimboloCarteira } from '#shared/dados/carteira'
import { mesclarCandlesMercado } from '../utils/mesclar-candles-mercado'

export type SituacaoMercado = 'conectando' | 'aoVivo' | 'reconectando' | 'desconectado'

const LIMITE_HISTORICO = 400
const candlesPendentes = new Map<number, Candle>()
let conexao: WebSocket | null = null
let temporizadorReconexao: ReturnType<typeof setTimeout> | undefined
let temporizadorRenovacao: ReturnType<typeof setTimeout> | undefined
let geracao = 0, falhas = 0, ativo = false, requisicaoHistorico = 0

export function useMercado() {
  const simbolo = useState('mercado-simbolo', () => 'BTCUSDT')
  const intervalo = useState<Intervalo>('mercado-intervalo', () => '1h')
  const cotacoes = useState<Record<string, CotacaoMercado>>('mercado-cotacoes', () => ({}))
  const candles = useState<Candle[]>('mercado-candles', () => [])
  const situacao = useState<SituacaoMercado>('mercado-situacao', () => 'conectando')
  const ultimaMensagem = useState('mercado-ultima', () => 0)
  const carregando = useState('mercado-carregando', () => true)
  const erro = useState<string | null>('mercado-erro', () => null)
  const livro = useState('mercado-livro', () => ({ compra: 0, venda: 0 }))
  async function historico() {
    const idRequisicao = ++requisicaoHistorico
    carregando.value = true
    erro.value = null
    const maisRecente = candles.value.at(-1)
    if (maisRecente) candlesPendentes.set(maisRecente.abertoEm, maisRecente)
    try {
      const { candles: linhas } = await $fetch<{ candles: Candle[] }>('/api/mercado/candles', {
        query: { simbolo: simbolo.value, intervalo: intervalo.value, limite: LIMITE_HISTORICO },
        retryDelay: 500,
      })
      if (idRequisicao !== requisicaoHistorico) return
      if (!linhas.length) throw new Error('Histórico vazio')
      candles.value = mesclarCandlesMercado(linhas, candlesPendentes.values())
      candlesPendentes.clear()
    } catch {
      if (idRequisicao === requisicaoHistorico) erro.value = 'O histórico de candles da Binance está indisponível.'
    }
    finally { if (idRequisicao === requisicaoHistorico) carregando.value = false }
  }
  async function cotacoesIniciais() {
    try { const dados = await $fetch<{ cotacoes: CotacaoMercado[] }>('/api/mercado/cotacoes'); for (const cotacao of dados.cotacoes) if (!cotacoes.value[cotacao.simbolo]) cotacoes.value[cotacao.simbolo] = cotacao }
    catch { /* A transmissão ao vivo ainda pode funcionar; o gráfico mostra o próprio estado de conexão. */ }
  }
  function conectar(atualizarHistorico = false) {
    if (!import.meta.client || !ativo) return
    const atual = ++geracao
    clearTimeout(temporizadorReconexao); clearTimeout(temporizadorRenovacao)
    conexao?.close()
    // Nomes dos fluxos e campos das mensagens seguem o protocolo da Binance.
    const fluxos = [...SIMBOLOS_CARTEIRA.map(item => `${item.toLowerCase()}@miniTicker`), `${simbolo.value.toLowerCase()}@kline_${intervalo.value}`, `${simbolo.value.toLowerCase()}@bookTicker`]
    situacao.value = falhas ? 'reconectando' : 'conectando'
    conexao = new WebSocket(`wss://stream.binance.com:443/stream?streams=${fluxos.join('/')}`)
    conexao.onopen = () => {
      if (atual !== geracao) return
      falhas = 0
      situacao.value = 'aoVivo'
      if ((atualizarHistorico || erro.value) && !carregando.value) void historico()
      temporizadorRenovacao = setTimeout(() => conectar(true), 23 * 3600000)
    }
    conexao.onmessage = evento => {
      if (atual !== geracao) return
      try {
        const pacote = JSON.parse(evento.data), dados = pacote.data ?? pacote
        ultimaMensagem.value = Date.now()
        if (dados.e === '24hrMiniTicker' && ehSimboloCarteira(dados.s)) cotacoes.value[dados.s] = { simbolo: dados.s, preco: Number(dados.c), variacaoPct: Number(dados.o) ? (Number(dados.c) / Number(dados.o) - 1) * 100 : 0, maxima: Number(dados.h), minima: Number(dados.l), volume: Number(dados.v), volumeCotacao: Number(dados.q) }
        if (dados.s === simbolo.value && dados.b !== undefined && dados.a !== undefined) livro.value = { compra: Number(dados.b), venda: Number(dados.a) }
        if (dados.e === 'kline' && dados.s === simbolo.value && dados.k.i === intervalo.value) {
          const k = dados.k, candle: Candle = { abertoEm: k.t, fechadoEm: k.T, abertura: Number(k.o), maxima: Number(k.h), minima: Number(k.l), fechamento: Number(k.c), volume: Number(k.v), volumeCotacao: Number(k.q) }
          if (!Object.values(candle).every(Number.isFinite)) return
          const linhas = candles.value
          if (carregando.value || !linhas.length) {
            const anterior = candlesPendentes.get(candle.abertoEm)
            if (!anterior || candle.volume >= anterior.volume) candlesPendentes.set(candle.abertoEm, candle)
            if (candlesPendentes.size > LIMITE_HISTORICO) candlesPendentes.delete(candlesPendentes.keys().next().value!)
          }
          // O gráfico fica vazio até a primeira busca do histórico dar certo.
          const ultimo = linhas.at(-1)
          if (!ultimo) return
          if (ultimo.abertoEm === candle.abertoEm && candle.volume >= ultimo.volume) candles.value = [...linhas.slice(0, -1), candle]
          else if (candle.abertoEm > ultimo.abertoEm) candles.value = [...linhas.slice(-999), candle]
        }
      } catch { /* Mensagem malformada é ignorada; preço de mercado nunca é substituído por valor inventado. */ }
    }
    conexao.onerror = () => { if (atual === geracao) situacao.value = 'desconectado' }
    conexao.onclose = () => { if (atual !== geracao || !ativo) return; situacao.value = 'reconectando'; falhas++; temporizadorReconexao = setTimeout(() => conectar(true), Math.min(30000, 1000 * 2 ** Math.min(falhas, 5))) }
  }
  function iniciar() { if (ativo) return; ativo = true; void cotacoesIniciais(); void historico(); conectar() }
  function parar() {
    ativo = false
    geracao++
    requisicaoHistorico++
    candlesPendentes.clear()
    clearTimeout(temporizadorReconexao)
    clearTimeout(temporizadorRenovacao)
    conexao?.close()
    conexao = null
  }
  function selecionar(proximoSimbolo: string, proximoIntervalo: Intervalo = intervalo.value) {
    if (!ehSimboloCarteira(proximoSimbolo) || (simbolo.value === proximoSimbolo && intervalo.value === proximoIntervalo)) return
    simbolo.value = proximoSimbolo
    intervalo.value = proximoIntervalo
    candles.value = []
    candlesPendentes.clear()
    livro.value = { compra: 0, venda: 0 }
    void historico()
    conectar()
  }
  return { simbolo, intervalo, cotacoes, candles, situacao, ultimaMensagem, carregando, erro, livro, iniciar, parar, selecionar, historico }
}
