import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from '../shared/validacao'
import { esquemaEstrategia, esquemaOpcoesBacktest, grupo, modeloPredefinido } from '../shared/utils/estrategia'
import { traduzirErroBinance } from '../server/servicos/erros-binance'

const TERMOS_PROIBIDOS = /\b(expected|invalid|too (small|big)|received|required|must|account|filter failure|timestamp|signature)\b/i
const primeiraMensagem = (resultado: { success: boolean; error?: { issues: { message: string }[] } }) => resultado.error?.issues[0]?.message ?? ''

describe('mensagens de validação', () => {
  it('importa o Zod só por shared/validacao.ts, onde o idioma é configurado', () => {
    const arquivos: string[] = []
    const andar = (pasta: string) => { for (const nome of readdirSync(pasta)) { const caminho = join(pasta, nome); if (statSync(caminho).isDirectory()) andar(caminho); else if (/\.(ts|vue|mjs)$/.test(nome)) arquivos.push(caminho) } }
    for (const pasta of ['app', 'server', 'shared', 'scripts', 'tests']) andar(pasta)
    const diretos = arquivos.filter(arquivo => !arquivo.endsWith(join('shared', 'validacao.ts')) && /from\s+['"]zod(\/[^'"]*)?['"]/.test(readFileSync(arquivo, 'utf8')))
    expect(diretos).toEqual([])
  })

  it('usa o locale pt nas regras sem mensagem própria', () => {
    expect(primeiraMensagem(z.string().safeParse(1))).toMatch(/^Entrada inválida/)
  })

  it('explica os erros da estratégia', () => {
    const periodo = modeloPredefinido()
    if (periodo.entrada.filhos[0]?.tipo === 'condicao') periodo.entrada.filhos[0].esquerda.periodo = 0
    expect(primeiraMensagem(esquemaEstrategia.safeParse(periodo))).toBe('O período do indicador deve ser um número inteiro entre 2 e 200.')
    const vazia = modeloPredefinido(); vazia.entrada.filhos = []
    expect(primeiraMensagem(esquemaEstrategia.safeParse(vazia))).toBe('Cada grupo precisa de ao menos uma regra.')
    expect(primeiraMensagem(esquemaEstrategia.safeParse({ ...modeloPredefinido(), nome: ' ab ' }))).toBe('O nome da estratégia precisa ter ao menos 3 caracteres.')
    expect(primeiraMensagem(esquemaEstrategia.safeParse({ ...modeloPredefinido(), intervalo: '5m' }))).toBe('Escolha o intervalo 1h, 4h ou 1d.')
    expect(primeiraMensagem(esquemaEstrategia.safeParse(null))).toBe('Envie a definição completa da estratégia.')
    const muitas = modeloPredefinido(); muitas.entrada = grupo('E', Array.from({ length: 17 }, () => modeloPredefinido().entrada.filhos[0]!))
    expect(primeiraMensagem(esquemaEstrategia.safeParse(muitas))).toBe('Cada grupo aceita até 16 regras.')
  })

  it('não deixa passar mensagem padrão do Zod nas regras da estratégia e do backtest', () => {
    const base = modeloPredefinido()
    const casos: unknown[] = [
      {}, { ...base, nome: 1 }, { ...base, descricao: 'x'.repeat(601) }, { ...base, entrada: { tipo: 'outro' } },
      { ...base, entrada: grupo('OU' as never, [{ tipo: 'condicao', esquerda: { tipo: 'serie', indicador: 'xyz', periodo: 14 }, operador: 'igual', direita: { tipo: 'constante', valor: '1' } } as never]) },
    ]
    for (const caso of casos) for (const problema of esquemaEstrategia.safeParse(caso).error?.issues ?? []) expect(problema.message).not.toMatch(TERMOS_PROIBIDOS)
    const opcoes = { inicio: Date.UTC(2026, 9, 10), fim: Date.UTC(2026, 9, 20), capitalInicial: 1000, taxa: 0.001, slippage: 0.0005 }
    for (const caso of [{}, { ...opcoes, capitalInicial: 10 }, { ...opcoes, taxa: 0.5 }, { ...opcoes, slippage: -1 }, { ...opcoes, inicio: 'ontem' }, { ...opcoes, inicio: Date.UTC(2026, 8, 1) }]) {
      const resultado = esquemaOpcoesBacktest.safeParse(caso)
      expect(resultado.success).toBe(false)
      for (const problema of resultado.error!.issues) expect(problema.message).not.toMatch(TERMOS_PROIBIDOS)
    }
    expect(primeiraMensagem(esquemaOpcoesBacktest.safeParse({ ...opcoes, capitalInicial: 10 }))).toBe('O capital inicial deve ficar entre 50 USDT e 100.000.000 USDT.')
  })
})

describe('erros da Binance', () => {
  it('traduz as recusas mais comuns', () => {
    expect(traduzirErroBinance(-2010, 'Account has insufficient balance for requested action.', 400)).toBe('Saldo insuficiente na conta demo para esta ordem.')
    expect(traduzirErroBinance(-1013, 'Filter failure: LOT_SIZE', 400)).toMatch(/quantidade/)
    expect(traduzirErroBinance(-1013, 'Filter failure: MIN_NOTIONAL', 400)).toMatch(/abaixo do mínimo/)
    expect(traduzirErroBinance(-1013, 'Filter failure: NOTIONAL', 400)).toMatch(/mínimo ou do máximo/)
    expect(traduzirErroBinance(-1013, 'Filter failure: PRICE_FILTER', 400)).toMatch(/preço/)
    expect(traduzirErroBinance(-1003, 'Too much request weight used; current limit is 6000 request weight per 1 MINUTE.', 429)).toMatch(/Limite de requisições/)
    expect(traduzirErroBinance(429, undefined, 429)).toMatch(/Limite de requisições/)
    expect(traduzirErroBinance(-1022, 'Signature for this request is not valid.', 400)).toMatch(/Assinatura/)
    expect(traduzirErroBinance(-1021, "Timestamp for this request was 1000ms ahead of the server's time.", 400)).toMatch(/fora da janela/)
  })

  it('usa uma mensagem genérica quando o código é desconhecido', () => {
    expect(traduzirErroBinance(-9999, 'Some brand new error.', 400)).toBe('A Binance recusou a requisição (código -9999).')
    expect(traduzirErroBinance(502, undefined, 502)).toMatch(/instabilidade/)
  })

  it('nunca devolve o texto original da Binance', () => {
    const originais: [number, string, number][] = [[-2010, 'Order would trigger immediately.', 400], [-1013, 'Invalid quantity.', 400], [-1100, "Illegal characters found in parameter 'symbol'.", 400], [-2015, 'Invalid API-key, IP, or permissions for action.', 401], [-1121, 'Invalid symbol.', 400], [-1013, 'Filter failure: ICEBERG_PARTS', 400]]
    for (const [codigo, original, status] of originais) {
      const traduzida = traduzirErroBinance(codigo, original, status)
      expect(traduzida).not.toContain(original)
      expect(traduzida).not.toMatch(TERMOS_PROIBIDOS)
    }
  })
})
