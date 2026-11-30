import { describe, expect, it } from 'vitest'
import { criarFixacaoSecao } from '../app/utils/fixacao-secao'

describe('destaque do índice "Nesta página"', () => {
  it('sem clique, o destaque segue a rolagem', () => {
    const fixacao = criarFixacaoSecao()
    expect(fixacao.fixadaEm(0)).toBeNull()
  })

  it('durante a rolagem até a seção clicada, o destaque fica nela', () => {
    const fixacao = criarFixacaoSecao()
    fixacao.iniciar('backtests')
    expect(fixacao.fixadaEm(0)).toBe('backtests')
    expect(fixacao.fixadaEm(400)).toBe('backtests')
  })

  it('ao chegar, continua na seção clicada até a pessoa rolar de novo', () => {
    const fixacao = criarFixacaoSecao()
    fixacao.iniciar('execucao')
    fixacao.assentar(1800)
    expect(fixacao.fixadaEm(1800)).toBe('execucao')
    expect(fixacao.fixadaEm(1801)).toBe('execucao')
    expect(fixacao.fixadaEm(1700)).toBeNull()
    expect(fixacao.fixadaEm(1800)).toBeNull()
  })

  it('rolagem interrompida pela pessoa devolve o destaque à rolagem', () => {
    const fixacao = criarFixacaoSecao()
    fixacao.iniciar('sinais')
    fixacao.liberar()
    expect(fixacao.fixadaEm(300)).toBeNull()
  })
})
