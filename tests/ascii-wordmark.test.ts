import { describe, expect, it } from 'vitest'
import { ASCII_WORDMARK } from '../app/utils/ascii-wordmark'
import { getGlyph } from '../app/utils/ascii-wordmark-renderer'

describe('getGlyph', () => {
  it('deixa vazia a célula apagada', () => {
    expect(getGlyph(0, 0)).toBe(' ')
  })

  it('põe a borda fraca do ponto no lado em que está a tinta', () => {
    expect(getGlyph(0, 0.2)).toBe('.')
    expect(getGlyph(0.2, 0)).toBe('\'')
  })

  it('usa o caractere mais denso na célula toda acesa', () => {
    expect(getGlyph(1, 1)).toBe('@')
  })
})

describe('ASCII_WORDMARK', () => {
  it('não tem espaço no fim das linhas nem caracteres fora do alfabeto do letreiro', () => {
    for (const line of ASCII_WORDMARK.split('\n')) expect(line).toBe(line.trimEnd())
    expect(ASCII_WORDMARK).toMatch(/^[ .,'"\-~:;=+*xoO#%@\n]+$/)
  })
})
