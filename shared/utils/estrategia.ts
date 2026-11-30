import { z } from 'zod'
import type { NoRegra, GrupoRegras, TipoSerie, OperandoSerie, DefinicaoEstrategia, Operador, Logica } from '../types/lab'

export const ROTULOS_SERIE: Record<TipoSerie, string> = { fechamento: 'Fechamento', volume: 'Volume', sma: 'Média simples', ema: 'Média exponencial', rsi: 'RSI', macd: 'MACD', macdSinal: 'Sinal MACD', macdHistograma: 'Histograma MACD', bbSuperior: 'Bollinger superior', bbCentral: 'Bollinger central', bbInferior: 'Bollinger inferior', atr: 'ATR' }
export const ROTULOS_OPERADOR: Record<Operador, string> = { maior: 'maior que', menor: 'menor que', maiorIgual: 'maior ou igual', menorIgual: 'menor ou igual', cruzaAcima: 'cruza acima', cruzaAbaixo: 'cruza abaixo' }
export function serie(tipo: TipoSerie, periodo = 14): OperandoSerie { return { tipo: 'serie', indicador: tipo, periodo, rapido: 12, lento: 26, sinal: 9, desvio: 2 } }
export function grupo(logica: Logica = 'E', filhos: NoRegra[] = []): GrupoRegras { return { tipo: 'grupo', logica, filhos } }
export function condicao(esquerda: TipoSerie = 'rsi', operador: Operador = 'menor', direita: number | TipoSerie = 30, periodo = 14): NoRegra { return { tipo: 'condicao', esquerda: serie(esquerda, periodo), operador, direita: typeof direita === 'number' ? { tipo: 'constante', valor: direita } : serie(direita, periodo) } }
export function modeloPredefinido(tipo: 'rsi' | 'ema' | 'macd' | 'bollinger' = 'rsi'): DefinicaoEstrategia {
  if (tipo === 'ema') { const entrada = condicao('ema', 'cruzaAcima', 'ema', 9); const saida = condicao('ema', 'cruzaAbaixo', 'ema', 9); if (entrada.tipo === 'condicao' && entrada.direita.tipo === 'serie') entrada.direita.periodo = 21; if (saida.tipo === 'condicao' && saida.direita.tipo === 'serie') saida.direita.periodo = 21; return { nome: 'Cruzamento EMA 9 / 21', descricao: 'Segue mudanças de tendência pelo cruzamento de médias exponenciais.', intervalo: '1h', entrada: grupo('E', [entrada]), saida: grupo('E', [saida]) } }
  if (tipo === 'macd') return { nome: 'Cruzamento MACD', descricao: 'Compara MACD (12, 26) com sua linha de sinal de 9 períodos.', intervalo: '1h', entrada: grupo('E', [condicao('macd', 'cruzaAcima', 'macdSinal')]), saida: grupo('E', [condicao('macd', 'cruzaAbaixo', 'macdSinal')]) }
  if (tipo === 'bollinger') return { nome: 'Reversão Bollinger', descricao: 'Entrada abaixo da banda inferior e saída na banda central (20, 2).', intervalo: '1h', entrada: grupo('E', [condicao('fechamento', 'menor', 'bbInferior', 20)]), saida: grupo('E', [condicao('fechamento', 'maior', 'bbCentral', 20)]) }
  return { nome: 'RSI · Reversão à média', descricao: 'Compra com RSI abaixo de 30 e vende acima de 70.', intervalo: '1h', entrada: grupo('E', [condicao()]), saida: grupo('E', [condicao('rsi', 'maior', 70)]) }
}

const esquemaSerie = z.object({ tipo: z.literal('serie'), indicador: z.enum(Object.keys(ROTULOS_SERIE) as [TipoSerie, ...TipoSerie[]]), periodo: z.number().int().min(2).max(200), rapido: z.number().int().min(2).max(100).default(12), lento: z.number().int().min(3).max(200).default(26), sinal: z.number().int().min(2).max(100).default(9), desvio: z.number().min(0.1).max(5).default(2) }).refine(v => v.rapido < v.lento, 'O período rápido deve ser menor que o lento.')
const esquemaOperando = z.union([esquemaSerie, z.object({ tipo: z.literal('constante'), valor: z.number().finite().min(-1e12).max(1e12) })])
const esquemaNo: z.ZodType<NoRegra> = z.lazy(() => z.union([z.object({ tipo: z.literal('condicao'), esquerda: esquemaSerie, operador: z.enum(Object.keys(ROTULOS_OPERADOR) as [Operador, ...Operador[]]), direita: esquemaOperando }), z.object({ tipo: z.literal('grupo'), logica: z.enum(['E', 'OU']), filhos: z.array(esquemaNo).min(1).max(16) })]))
export const esquemaEstrategia = z.object({ nome: z.string().trim().min(3).max(90), descricao: z.string().trim().max(600), intervalo: z.enum(['1h', '4h', '1d']), entrada: esquemaNo, saida: esquemaNo }).superRefine((valor, contexto) => {
  let contagem = 0
  const visitar = (no: NoRegra, profundidade: number) => { contagem++; if (profundidade > 4) contexto.addIssue({ code: 'custom', message: 'Use no máximo quatro níveis de regras.' }); if (no.tipo === 'grupo') no.filhos.forEach(n => visitar(n, profundidade + 1)) }
  visitar(valor.entrada, 0); visitar(valor.saida, 0)
  if (valor.entrada.tipo !== 'grupo' || valor.saida.tipo !== 'grupo' || contagem > 64) contexto.addIssue({ code: 'custom', message: 'A estratégia deve ter grupos de entrada e saída e até 64 regras.' })
}).transform(valor => valor as DefinicaoEstrategia)
export const esquemaOpcoesBacktest = z.object({ inicio: z.number().int().min(Date.UTC(2026, 9, 3)), fim: z.number().int(), capitalInicial: z.number().min(50).max(1e8), taxa: z.number().min(0).max(0.05), slippage: z.number().min(0).max(0.05) }).refine(v => v.fim > v.inicio && v.fim - v.inicio <= 180 * 86400000 && v.fim <= Date.now(), 'Selecione até 180 dias completos, sem datas futuras.')
