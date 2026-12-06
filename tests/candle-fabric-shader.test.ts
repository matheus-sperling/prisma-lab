import { describe, expect, it } from 'vitest'
import { FRAGMENT_SHADER_SOURCE, UNIFORM_NAMES, VERTEX_SHADER_SOURCE } from '../app/utils/candle-fabric/shader'

// Palavras reservadas do GLSL ES 3.00 (seção 3.7 da especificação) que não são tipos nem
// qualificadores em uso. Usar qualquer uma como nome de variável faz o shader não compilar e o fundo
// some.
const RESERVED_WORDS = [
  'attribute', 'varying', 'coherent', 'volatile', 'restrict', 'readonly', 'writeonly', 'resource',
  'atomic_uint', 'noperspective', 'patch', 'sample', 'subroutine', 'common', 'partition', 'active',
  'asm', 'class', 'union', 'enum', 'typedef', 'template', 'this', 'goto', 'inline', 'noinline',
  'public', 'static', 'extern', 'external', 'interface', 'long', 'short', 'double', 'half', 'fixed',
  'unsigned', 'superp', 'input', 'output', 'hvec2', 'hvec3', 'hvec4', 'dvec2', 'dvec3', 'dvec4',
  'fvec2', 'fvec3', 'fvec4', 'filter', 'sizeof', 'cast', 'namespace', 'using',
]

function getDeclaredNames(source: string) {
  const typed = [...source.matchAll(/\b(?:float|int|bool|vec[234]|mat[234])\s+([A-Za-z_]\w*)/g)].map(match => match[1])
  const chained = [...source.matchAll(/,\s*([A-Za-z_]\w*)\s*=/g)].map(match => match[1])
  return new Set([...typed, ...chained])
}

describe('shader do tecido de candles', () => {
  it.each([
    ['vértice', VERTEX_SHADER_SOURCE],
    ['fragmento', FRAGMENT_SHADER_SOURCE],
  ])('o shader de %s não usa palavras reservadas do GLSL como nome', (_, source) => {
    const names = [...getDeclaredNames(source)]
    expect(names.filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })

  it('todo uniform que o motor envia está declarado no shader de fragmento', () => {
    const declared = [...FRAGMENT_SHADER_SOURCE.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
    expect(UNIFORM_NAMES.filter(name => !declared.includes(name))).toEqual([])
  })

  it('sai limpo, sem grão de filme por cima do tecido', () => {
    expect(FRAGMENT_SHADER_SOURCE).not.toMatch(/grain/)
  })

  it('o motor envia a velocidade do cursor para a lente ASCII', () => {
    expect(UNIFORM_NAMES).toContain('uCursorVelocity')
  })

  it('o shader de vértice só posiciona o triângulo: as funções do tecido ficam no de fragmento', () => {
    const functions = [...VERTEX_SHADER_SOURCE.matchAll(/^\s*(?:void|float|vec[234])\s+(\w+)\s*\(/gm)].map(match => match[1])
    expect(functions).toEqual(['main'])
  })
})
