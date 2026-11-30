import type { Candle, OperandoSerie, NoRegra, DefinicaoEstrategia, Avaliacao, Operando } from '../types/lab'

export type Valores = (number | undefined)[]
export function sma(entrada: Valores, periodo: number): Valores {
  const saida: Valores = Array(entrada.length)
  let soma = 0, contagem = 0
  for (let i = 0; i < entrada.length; i++) {
    const valor = entrada[i]
    if (valor !== undefined) { soma += valor; contagem++ }
    if (i >= periodo) { const anterior = entrada[i - periodo]; if (anterior !== undefined) { soma -= anterior; contagem-- } }
    if (contagem === periodo) saida[i] = soma / periodo
  }
  return saida
}
export function ema(entrada: Valores, periodo: number): Valores {
  const saida: Valores = Array(entrada.length)
  let semente: number[] = [], anterior: number | undefined
  for (let i = 0; i < entrada.length; i++) {
    const valor = entrada[i]
    if (valor === undefined) { semente = []; anterior = undefined; continue }
    if (anterior === undefined) {
      semente.push(valor)
      if (semente.length === periodo) anterior = semente.reduce((a, b) => a + b, 0) / periodo
    } else anterior = valor * (2 / (periodo + 1)) + anterior * (1 - 2 / (periodo + 1))
    if (anterior !== undefined) saida[i] = anterior
  }
  return saida
}
export function rsi(entrada: number[], periodo: number): Valores {
  const saida: Valores = Array(entrada.length)
  let ganho = 0, perda = 0
  for (let i = 1; i < entrada.length; i++) {
    const delta = entrada[i]! - entrada[i - 1]!
    if (i <= periodo) { ganho += Math.max(0, delta) / periodo; perda += Math.max(0, -delta) / periodo }
    else { ganho = (ganho * (periodo - 1) + Math.max(0, delta)) / periodo; perda = (perda * (periodo - 1) + Math.max(0, -delta)) / periodo }
    if (i >= periodo) saida[i] = ganho === 0 && perda === 0 ? 50 : perda === 0 ? 100 : 100 - 100 / (1 + ganho / perda)
  }
  return saida
}
export function atr(candles: Candle[], periodo: number): Valores {
  const saida: Valores = Array(candles.length)
  let valor = 0
  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i]!, anterior = candles[i - 1]?.fechamento ?? candle.abertura
    const amplitude = Math.max(candle.maxima - candle.minima, Math.abs(candle.maxima - anterior), Math.abs(candle.minima - anterior))
    if (i < periodo) valor += amplitude / periodo
    else valor = (valor * (periodo - 1) + amplitude) / periodo
    if (i >= periodo - 1) saida[i] = valor
  }
  return saida
}
export function indicador(candles: Candle[], referencia: OperandoSerie): Valores {
  const fechamentos = candles.map(c => c.fechamento)
  if (referencia.indicador === 'fechamento') return fechamentos
  if (referencia.indicador === 'volume') return candles.map(c => c.volume)
  if (referencia.indicador === 'sma') return sma(fechamentos, referencia.periodo)
  if (referencia.indicador === 'ema') return ema(fechamentos, referencia.periodo)
  if (referencia.indicador === 'rsi') return rsi(fechamentos, referencia.periodo)
  if (referencia.indicador === 'atr') return atr(candles, referencia.periodo)
  if (referencia.indicador.startsWith('macd')) {
    const rapida = ema(fechamentos, referencia.rapido), lenta = ema(fechamentos, referencia.lento)
    const linha = rapida.map((v, i) => v !== undefined && lenta[i] !== undefined ? v - lenta[i]! : undefined)
    if (referencia.indicador === 'macd') return linha
    const sinal = ema(linha, referencia.sinal)
    return referencia.indicador === 'macdSinal' ? sinal : linha.map((v, i) => v !== undefined && sinal[i] !== undefined ? v - sinal[i]! : undefined)
  }
  const media = sma(fechamentos, referencia.periodo)
  if (referencia.indicador === 'bbCentral') return media
  return media.map((valor, i) => {
    if (valor === undefined) return undefined
    const variancia = fechamentos.slice(i - referencia.periodo + 1, i + 1).reduce((soma, x) => soma + (x - valor) ** 2, 0) / referencia.periodo
    return valor + (referencia.indicador === 'bbSuperior' ? 1 : -1) * referencia.desvio * Math.sqrt(variancia)
  })
}
export const chaveReferencia = (referencia: OperandoSerie) => JSON.stringify(referencia)
export function referenciasEstrategia(definicao: DefinicaoEstrategia): OperandoSerie[] {
  const referencias = new Map<string, OperandoSerie>()
  const visitar = (no: NoRegra) => { if (no.tipo === 'grupo') no.filhos.forEach(visitar); else { referencias.set(chaveReferencia(no.esquerda), no.esquerda); if (no.direita.tipo === 'serie') referencias.set(chaveReferencia(no.direita), no.direita) } }
  visitar(definicao.entrada); visitar(definicao.saida)
  return [...referencias.values()]
}
export function periodosAquecimento(definicao: DefinicaoEstrategia): number {
  return Math.max(3, ...referenciasEstrategia(definicao).map(referencia => referencia.indicador.startsWith('macd') ? referencia.lento + referencia.sinal + 2 : ['fechamento', 'volume'].includes(referencia.indicador) ? 2 : referencia.periodo + 2))
}
export function compilarEstrategia(candles: Candle[], definicao: DefinicaoEstrategia) {
  const referencias = referenciasEstrategia(definicao)
  const cache = new Map(referencias.map(referencia => [chaveReferencia(referencia), indicador(candles, referencia)]))
  const ler = (operando: Operando, i: number): number | undefined => operando.tipo === 'constante' ? operando.valor : cache.get(chaveReferencia(operando))?.[i]
  const avaliar = (no: NoRegra, i: number): boolean => {
    if (no.tipo === 'grupo') return no.logica === 'E' ? no.filhos.every(filho => avaliar(filho, i)) : no.filhos.some(filho => avaliar(filho, i))
    const esquerda = ler(no.esquerda, i), direita = ler(no.direita, i)
    if (esquerda === undefined || direita === undefined) return false
    if (no.operador === 'maior') return esquerda > direita
    if (no.operador === 'menor') return esquerda < direita
    if (no.operador === 'maiorIgual') return esquerda >= direita
    if (no.operador === 'menorIgual') return esquerda <= direita
    const esquerdaAnterior = ler(no.esquerda, i - 1), direitaAnterior = ler(no.direita, i - 1)
    if (esquerdaAnterior === undefined || direitaAnterior === undefined) return false
    return no.operador === 'cruzaAcima' ? esquerdaAnterior <= direitaAnterior && esquerda > direita : esquerdaAnterior >= direitaAnterior && esquerda < direita
  }
  return (indice: number, temPosicao: boolean): Avaliacao => {
    const valores = Object.fromEntries(referencias.map(referencia => [`${referencia.indicador}(${referencia.indicador.startsWith('macd') ? `${referencia.rapido},${referencia.lento},${referencia.sinal}` : referencia.periodo})`, cache.get(chaveReferencia(referencia))?.[indice] ?? null]))
    if (Object.values(valores).some(valor => valor === null)) return { decisao: 'MANTER', motivo: 'Aguardando aquecimento dos indicadores.', valores }
    if (avaliar(definicao.saida, indice)) return { decisao: temPosicao ? 'SELL' : 'MANTER', motivo: temPosicao ? 'Condições de saída atendidas.' : 'Condições de saída ativas; permanece em caixa.', valores }
    if (avaliar(definicao.entrada, indice)) return { decisao: temPosicao ? 'MANTER' : 'BUY', motivo: temPosicao ? 'Posição já aberta neste experimento.' : 'Condições de entrada atendidas.', valores }
    return { decisao: 'MANTER', motivo: 'Nenhuma condição de operação atendida.', valores }
  }
}
