import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from '../shared/validation'
import { strategySchema, backtestOptionsSchema, group, createPresetStrategy } from '../shared/utils/strategy'
import { translateBinanceError } from '../server/services/binance-errors'

const ENGLISH_TERMS = /\b(expected|invalid|too (small|big)|received|required|must|account|filter failure|timestamp|signature)\b/i
const getFirstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues[0]?.message ?? ''

describe('mensagens de validação', () => {
  it('importa o Zod só por shared/validation.ts, onde o idioma é configurado', () => {
    const files: string[] = []
    const andar = (folder: string) => { for (const name of readdirSync(folder)) { const path = join(folder, name); if (statSync(path).isDirectory()) andar(path); else if (/\.(ts|vue|mjs)$/.test(name)) files.push(path) } }
    for (const folder of ['app', 'server', 'shared', 'scripts', 'tests']) andar(folder)
    const directImports = files.filter(file => !file.endsWith(join('shared', 'validation.ts')) && /from\s+['"]zod(\/[^'"]*)?['"]/.test(readFileSync(file, 'utf8')))
    expect(directImports).toEqual([])
  })

  it('usa o locale pt nas regras sem mensagem própria', () => {
    expect(getFirstMessage(z.string().safeParse(1))).toMatch(/^Entrada inválida/)
  })

  it('explica os erros da estratégia', () => {
    const period = createPresetStrategy()
    if (period.entry.children[0]?.type === 'condition') period.entry.children[0].left.period = 0
    expect(getFirstMessage(strategySchema.safeParse(period))).toBe('O período do indicador deve ser um número inteiro entre 2 e 200.')
    const empty = createPresetStrategy(); empty.entry.children = []
    expect(getFirstMessage(strategySchema.safeParse(empty))).toBe('Cada grupo precisa de ao menos uma regra.')
    expect(getFirstMessage(strategySchema.safeParse({ ...createPresetStrategy(), name: ' ab ' }))).toBe('O nome da estratégia precisa ter ao menos 3 caracteres.')
    expect(getFirstMessage(strategySchema.safeParse({ ...createPresetStrategy(), interval: '5m' }))).toBe('Escolha o intervalo 1h, 4h ou 1d.')
    expect(getFirstMessage(strategySchema.safeParse(null))).toBe('Envie a definição completa da estratégia.')
    const oversized = createPresetStrategy(); oversized.entry = group('AND', Array.from({ length: 17 }, () => createPresetStrategy().entry.children[0]!))
    expect(getFirstMessage(strategySchema.safeParse(oversized))).toBe('Cada grupo aceita até 16 regras.')
  })

  it('não deixa passar mensagem padrão do Zod nas regras da estratégia e do backtest', () => {
    const base = createPresetStrategy()
    const cases: unknown[] = [
      {}, { ...base, name: 1 }, { ...base, description: 'x'.repeat(601) }, { ...base, entry: { type: 'outro' } },
      { ...base, entry: group('OR' as never, [{ type: 'condition', left: { type: 'series', series: 'xyz', period: 14 }, operator: 'igual', right: { type: 'constant', value: '1' } } as never]) },
    ]
    for (const testCase of cases) for (const problem of strategySchema.safeParse(testCase).error?.issues ?? []) expect(problem.message).not.toMatch(ENGLISH_TERMS)
    const options = { startTime: Date.UTC(2026, 9, 10), endTime: Date.UTC(2026, 9, 20), initialCapital: 1000, feeRate: 0.001, slippageRate: 0.0005 }
    for (const testCase of [{}, { ...options, initialCapital: 10 }, { ...options, feeRate: 0.5 }, { ...options, slippageRate: -1 }, { ...options, startTime: 'ontem' }, { ...options, startTime: Date.UTC(2026, 8, 1) }]) {
      const result = backtestOptionsSchema.safeParse(testCase)
      expect(result.success).toBe(false)
      for (const problem of result.error!.issues) expect(problem.message).not.toMatch(ENGLISH_TERMS)
    }
    expect(getFirstMessage(backtestOptionsSchema.safeParse({ ...options, initialCapital: 10 }))).toBe('O capital inicial deve ficar entre 50 USDT e 100.000.000 USDT.')
  })
})

describe('erros da Binance', () => {
  it('traduz as recusas mais comuns', () => {
    expect(translateBinanceError(-2010, 'Account has insufficient balance for requested action.', 400)).toBe('Saldo insuficiente na conta demo para esta ordem.')
    expect(translateBinanceError(-1013, 'Filter failure: LOT_SIZE', 400)).toMatch(/quantidade/)
    expect(translateBinanceError(-1013, 'Filter failure: MIN_NOTIONAL', 400)).toMatch(/abaixo do mínimo/)
    expect(translateBinanceError(-1013, 'Filter failure: NOTIONAL', 400)).toMatch(/mínimo ou do máximo/)
    expect(translateBinanceError(-1013, 'Filter failure: PRICE_FILTER', 400)).toMatch(/preço/)
    expect(translateBinanceError(-1003, 'Too much request weight used; current limit is 6000 request weight per 1 MINUTE.', 429)).toMatch(/Limite de requisições/)
    expect(translateBinanceError(429, undefined, 429)).toMatch(/Limite de requisições/)
    expect(translateBinanceError(-1022, 'Signature for this request is not valid.', 400)).toMatch(/Assinatura/)
    expect(translateBinanceError(-1021, "Timestamp for this request was 1000ms ahead of the server's time.", 400)).toMatch(/fora da janela/)
  })

  it('usa uma mensagem genérica quando o código é desconhecido', () => {
    expect(translateBinanceError(-9999, 'Some brand new error.', 400)).toBe('A Binance recusou a requisição (código -9999).')
    expect(translateBinanceError(502, undefined, 502)).toMatch(/instabilidade/)
  })

  it('nunca devolve o texto original da Binance', () => {
    const originals: [number, string, number][] = [[-2010, 'Order would trigger immediately.', 400], [-1013, 'Invalid quantity.', 400], [-1100, "Illegal characters found in parameter 'symbol'.", 400], [-2015, 'Invalid API-key, IP, or permissions for action.', 401], [-1121, 'Invalid symbol.', 400], [-1013, 'Filter failure: ICEBERG_PARTS', 400]]
    for (const [code, original, status] of originals) {
      const translated = translateBinanceError(code, original, status)
      expect(translated).not.toContain(original)
      expect(translated).not.toMatch(ENGLISH_TERMS)
    }
  })
})
