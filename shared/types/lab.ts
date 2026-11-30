export type Intervalo = '1h' | '4h' | '1d'
export const INTERVALO_MS: Record<Intervalo, number> = { '1h': 3600000, '4h': 14400000, '1d': 86400000 }
export interface Candle { abertoEm: number; fechadoEm: number; abertura: number; maxima: number; minima: number; fechamento: number; volume: number; volumeCotacao: number }
export type TipoSerie = 'fechamento' | 'volume' | 'sma' | 'ema' | 'rsi' | 'macd' | 'macdSinal' | 'macdHistograma' | 'bbSuperior' | 'bbCentral' | 'bbInferior' | 'atr'
export interface OperandoSerie { tipo: 'serie'; indicador: TipoSerie; periodo: number; rapido: number; lento: number; sinal: number; desvio: number }
export interface OperandoConstante { tipo: 'constante'; valor: number }
export type Operando = OperandoSerie | OperandoConstante
export type Operador = 'maior' | 'menor' | 'maiorIgual' | 'menorIgual' | 'cruzaAcima' | 'cruzaAbaixo'
export type Logica = 'E' | 'OU'
export interface Condicao { tipo: 'condicao'; esquerda: OperandoSerie; operador: Operador; direita: Operando }
export interface GrupoRegras { tipo: 'grupo'; logica: Logica; filhos: NoRegra[] }
export type NoRegra = Condicao | GrupoRegras
export interface DefinicaoEstrategia { nome: string; descricao: string; intervalo: Intervalo; entrada: GrupoRegras; saida: GrupoRegras }
export type Decisao = 'BUY' | 'SELL' | 'MANTER'
export interface Avaliacao { decisao: Decisao; motivo: string; valores: Record<string, number | null> }
export interface Negociacao { id: string; idExperimento?: string; simbolo: string; lado: 'BUY' | 'SELL'; tempo: number; preco: number; quantidade: number; valor: number; taxa: number; resultado: number | null; motivo: string; status: string; origem: 'BACKTEST' | 'DEMO' }
export interface PontoPatrimonio { tempo: number; patrimonio: number; referencia: number; drawdown: number }
export interface OpcoesBacktest { inicio: number; fim: number; capitalInicial: number; taxa: number; slippage: number }
export interface CoberturaSimbolo { simbolo: string; candles: number; primeiro: number | null; ultimo: number | null; aviso: string | null }
export interface ResultadoBacktest { capitalInicial: number; patrimonioFinal: number; resultadoLiquido: number; retornoPct: number; retornoReferenciaPct: number; drawdownMaximoPct: number; taxaAcerto: number | null; fatorLucro: number | null; operacoesFechadas: number; taxasTotais: number; negociacoes: Negociacao[]; patrimonio: PontoPatrimonio[]; cobertura: CoberturaSimbolo[]; versaoMotor: string; hashDados?: string; geradoEm: string }
export interface CotacaoMercado { simbolo: string; preco: number; variacaoPct: number; maxima: number; minima: number; volume: number; volumeCotacao: number }
