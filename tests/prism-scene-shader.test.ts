import { describe, expect, it } from 'vitest'
import { ASCII_CANDLES_FRAGMENT, BACKDROP_VERTEX, FAN_FRAGMENT } from '../app/utils/prism-scene/shaders'

// Palavras reservadas do GLSL ES (1.00 e 3.00) que não são tipos em uso: como nome de variável,
// o shader não compila e o fundo da landing some.
const RESERVED_WORDS = [
  'attribute', 'varying', 'sample', 'filter', 'input', 'output', 'common', 'partition', 'active', 'class',
  'union', 'enum', 'typedef', 'template', 'this', 'goto', 'inline', 'public', 'static', 'extern',
  'external', 'interface', 'long', 'short', 'double', 'half', 'fixed', 'unsigned', 'cast', 'namespace', 'using',
]

function getDeclaredNames(source: string) {
  return [...source.matchAll(/\b(?:float|int|bool|vec[234]|mat[234])\s+([A-Za-z_]\w*)/g)].map(match => match[1]!)
}

describe('fundo de candles em ASCII da landing', () => {
  it('não usa palavras reservadas do GLSL como nome', () => {
    expect(getDeclaredNames(ASCII_CANDLES_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })

  it('declara os uniforms que o motor envia', () => {
    const declared = [...ASCII_CANDLES_FRAGMENT.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
    expect(declared).toEqual(expect.arrayContaining(['uTime', 'uResolution', 'uPixelRatio', 'uLight']))
  })

  it('fica em GLSL 1, como o ShaderMaterial do three espera: sem versão nem saída própria', () => {
    for (const source of [ASCII_CANDLES_FRAGMENT, BACKDROP_VERTEX]) {
      expect(source).not.toMatch(/#version|\bout\s+vec4|fwidth/)
    }
  })

  it('traz o gráfico e os glifos do tecido do login, sem cópia', () => {
    expect(ASCII_CANDLES_FRAGMENT).toContain('vec4 sampleChart(')
    expect(ASCII_CANDLES_FRAGMENT).toContain('float glyphCoverage(')
  })
})

describe('leque iridescente do espectro', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    const declared = [...FAN_FRAGMENT.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
    expect(declared).toEqual(expect.arrayContaining(['uTime', 'uIntensity', 'uExit', 'uTopAngle', 'uSpread', 'uLength']))
    expect(getDeclaredNames(FAN_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })

  it('pinta uma folha contínua: a posição no leque vem do ângulo, não de filetes', () => {
    expect(FAN_FRAGMENT).toContain('atan(')
    expect(FAN_FRAGMENT).not.toMatch(/#version|out\s+vec4/)
  })
})
