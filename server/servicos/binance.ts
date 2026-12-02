import { createHmac } from 'node:crypto'
import type { Candle, Intervalo, CotacaoMercado } from '../../shared/types/lab'
import { SIMBOLOS_CARTEIRA } from '../../shared/dados/carteira'
import { traduzirErroBinance } from './erros-binance'

export const BASE_MERCADO = 'https://data-api.binance.vision/api/v3'
export const BASE_DEMO = 'https://demo-api.binance.com/api/v3'
export class ErroBinance extends Error {
  constructor(public codigo: number, mensagem: string, public status: number, public incerta = false) { super(mensagem); this.name = 'ErroBinance' }
}
// Os campos das interfaces abaixo seguem o protocolo da Binance e ficam em inglês.
type Parametros = Record<string, string | number | boolean | undefined>
interface Filtro { filterType: string; minQty?: string; maxQty?: string; stepSize?: string; minNotional?: string; maxNotional?: string; applyMinToMarket?: boolean; applyMaxToMarket?: boolean; applyToMarket?: boolean; tickSize?: string }
export interface SimboloCorretora { symbol: string; baseAsset: string; quoteAsset: string; status: string; isSpotTradingAllowed: boolean; quoteOrderQtyMarketAllowed: boolean; filters: Filtro[]; orderTypes: string[]; quoteAssetPrecision: number; baseAssetPrecision: number }
export interface ContaDemo { canTrade: boolean; balances: { asset: string; free: string; locked: string }[]; makerCommission?: number; takerCommission?: number; commissionRates?: { maker: string; taker: string } }
export interface OrdemBinance { symbol: string; orderId: number; clientOrderId: string; status: string; executedQty: string; cummulativeQuoteQty: string; transactTime?: number; updateTime?: number }
export interface ExecucaoBinance { id: number; orderId: number; price: string; qty: string; quoteQty: string; commission: string; commissionAsset: string; time: number; isBuyer: boolean }
let cacheCorretora: { em: number; simbolos: SimboloCorretora[] } | undefined
let cacheRelogio = { em: 0, diferenca: 0 }
function montarConsulta(parametros: Parametros) { const consulta = new URLSearchParams(); Object.entries(parametros).forEach(([chave, valor]) => { if (valor !== undefined) consulta.set(chave, String(valor)) }); return consulta }
async function requisitar<T>(base: string, caminho: string, parametros: Parametros = {}, metodo = 'GET', assinada = false): Promise<T> {
  const consulta = montarConsulta(parametros)
  const cabecalhos: Record<string, string> = {}
  if (assinada) {
    if (!process.env.BINANCE_DEMO_API_KEY || !process.env.BINANCE_DEMO_API_SECRET) throw new ErroBinance(-2015, 'Configure as duas chaves da Binance Demo nas variáveis de ambiente.', 503)
    if (Date.now() - cacheRelogio.em > 30000) {
      const inicio = Date.now()
      const relogio = await requisitar<{ serverTime: number }>(BASE_DEMO, '/time')
      cacheRelogio = { em: Date.now(), diferenca: relogio.serverTime - (inicio + Date.now()) / 2 }
    }
    consulta.set('timestamp', String(Math.round(Date.now() + cacheRelogio.diferenca)))
    consulta.set('recvWindow', '5000')
    consulta.set('signature', createHmac('sha256', process.env.BINANCE_DEMO_API_SECRET).update(consulta.toString()).digest('hex'))
    cabecalhos['X-MBX-APIKEY'] = process.env.BINANCE_DEMO_API_KEY
  }
  let resposta: Response
  try { resposta = await fetch(`${base}${caminho}?${consulta}`, { method: metodo, headers: cabecalhos, signal: AbortSignal.timeout(12000) }) }
  catch { throw new ErroBinance(-1007, 'A Binance não respondeu a tempo. O estado da ordem precisa ser consultado.', 504, metodo === 'POST') }
  let dados: { code?: number; msg?: string } | undefined
  try { dados = await resposta.json() as { code?: number; msg?: string } } catch { dados = undefined }
  if (!dados) {
    // Corpo que não é JSON (página de erro de um proxy, por exemplo): num POST a ordem pode ter sido aceita.
    console.warn(`binance: ${metodo} ${caminho} respondeu HTTP ${resposta.status} sem JSON.`)
    const codigo = resposta.ok ? -1006 : resposta.status
    throw new ErroBinance(codigo, traduzirErroBinance(codigo, undefined, resposta.status), resposta.status, metodo === 'POST')
  }
  if (!resposta.ok || (dados.code !== undefined && dados.code < 0)) {
    const codigo = dados.code ?? resposta.status
    const incerta = metodo === 'POST' && (resposta.status >= 500 || codigo === -1007 || codigo === -1006)
    // O texto original da Binance fica só no log do servidor; o banco e a tela recebem a tradução.
    console.warn(`binance: ${metodo} ${caminho} respondeu HTTP ${resposta.status}, código ${codigo}: ${dados.msg ?? '(sem mensagem)'}`)
    if (codigo === -1021) cacheRelogio = { em: 0, diferenca: 0 }
    throw new ErroBinance(codigo, traduzirErroBinance(codigo, dados.msg, resposta.status), resposta.status, incerta)
  }
  return dados as T
}
export async function simbolosCorretora(forcar = false): Promise<SimboloCorretora[]> {
  if (!forcar && cacheCorretora && Date.now() - cacheCorretora.em < 600000) return cacheCorretora.simbolos
  const resultado = await requisitar<{ symbols: SimboloCorretora[] }>(BASE_DEMO, '/exchangeInfo')
  const simbolos = resultado.symbols.filter(item => SIMBOLOS_CARTEIRA.includes(item.symbol))
  cacheCorretora = { em: Date.now(), simbolos }
  return simbolos
}
export async function cotacoesMercado(): Promise<CotacaoMercado[]> {
  const dados = await requisitar<Record<string, string>[]>(BASE_MERCADO, '/ticker/24hr', { symbols: JSON.stringify(SIMBOLOS_CARTEIRA) })
  return dados.map(linha => ({ simbolo: linha.symbol!, preco: Number(linha.lastPrice), variacaoPct: Number(linha.priceChangePercent), maxima: Number(linha.highPrice), minima: Number(linha.lowPrice), volume: Number(linha.volume), volumeCotacao: Number(linha.quoteVolume) }))
}
/** `opcoes` usa os nomes de parâmetro da Binance (startTime, endTime, limit). */
export async function candlesMercado(simbolo: string, intervalo: Intervalo, opcoes: { startTime?: number; endTime?: number; limit?: number } = {}): Promise<Candle[]> {
  const linhas = await requisitar<(string | number)[][]>(BASE_MERCADO, '/klines', { symbol: simbolo, interval: intervalo, ...opcoes })
  return linhas.map(linha => ({ abertoEm: Number(linha[0]), abertura: Number(linha[1]), maxima: Number(linha[2]), minima: Number(linha[3]), fechamento: Number(linha[4]), volume: Number(linha[5]), fechadoEm: Number(linha[6]), volumeCotacao: Number(linha[7]) }))
}
export const contaDemo = () => requisitar<ContaDemo>(BASE_DEMO, '/account', { omitZeroBalances: true }, 'GET', true)
export const consultarOrdem = (simbolo: string, idOrdemCliente: string) => requisitar<OrdemBinance>(BASE_DEMO, '/order', { symbol: simbolo, origClientOrderId: idOrdemCliente }, 'GET', true)
export const negociacoesDaOrdem = (simbolo: string, idOrdem: string) => requisitar<ExecucaoBinance[]>(BASE_DEMO, '/myTrades', { symbol: simbolo, orderId: idOrdem, limit: 1000 }, 'GET', true)
/** Parâmetros aceitos pela Binance em POST /order. Os nomes são do protocolo e ficam em inglês. */
export type ParametrosOrdem = { symbol: string; side: 'BUY' | 'SELL'; newClientOrderId: string; quoteOrderQty?: string; quantity?: string }
export const enviarOrdem = (parametros: ParametrosOrdem) => requisitar<OrdemBinance>(BASE_DEMO, '/order', { ...parametros, type: 'MARKET', newOrderRespType: 'FULL' }, 'POST', true)
