import { describe, expect, it } from 'vitest'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, FAN_FRAGMENT, FOG_BACKDROP_FRAGMENT, SCATTER_SIMULATION_FRAGMENT,
  SPECTRUM_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, VEIL_FRAGMENT,
} from '../app/utils/prism-scene/shaders'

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

describe('fundo de névoa da landing', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    const declared = [...FOG_BACKDROP_FRAGMENT.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
    expect(declared).toEqual(expect.arrayContaining(['uTime', 'uResolution', 'uLight']))
    expect(getDeclaredNames(FOG_BACKDROP_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })

  it('não desenha quadrados: fumaça em ruído de gradiente girado, sem a grade do ruído de valor', () => {
    expect(FOG_BACKDROP_FRAGMENT).not.toMatch(/float noise\(|float fbm\(/)
    expect(FOG_BACKDROP_FRAGMENT).toContain('mat2')
    expect(FOG_BACKDROP_FRAGMENT).toContain('float gradientNoise(')
  })

  it('pontilha em forma triangular, de -1 a +1 degrau, somando dois ruídos independentes e sem sin sobre gl_FragCoord', () => {
    expect(FOG_BACKDROP_FRAGMENT).not.toMatch(/sin\([^;]*gl_FragCoord/)
    expect(FOG_BACKDROP_FRAGMENT).toContain('52.9829189')
    expect(FOG_BACKDROP_FRAGMENT).toContain('getInterleavedNoise(pixel) + getPixelHash(pixel) - 1.0')
    expect(FOG_BACKDROP_FRAGMENT).toContain('getDither(gl_FragCoord.xy)')
  })

  it('fica em GLSL 1, como o ShaderMaterial do three espera: sem versão nem saída própria', () => {
    for (const source of [FOG_BACKDROP_FRAGMENT, ASCII_PARTICLE_VERTEX, ASCII_PARTICLE_FRAGMENT, SCATTER_SIMULATION_FRAGMENT, BACKDROP_VERTEX, SPECTRUM_PARTICLE_VERTEX, SPECTRUM_PARTICLE_FRAGMENT]) {
      expect(source).not.toMatch(/#version|\bout\s+vec4|fwidth/)
    }
  })
})

describe('véu do lado do texto, dentro da cena', () => {
  it('escurece com pontilhado próprio, para o véu não achatar os tons de preto em anéis', () => {
    expect(getUniforms(VEIL_FRAGMENT)).toEqual(expect.arrayContaining(['uIsNarrow']))
    expect(getDeclaredNames(VEIL_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    expect(VEIL_FRAGMENT).toContain('getDither(gl_FragCoord.xy)')
    expect(VEIL_FRAGMENT).not.toMatch(/#version|\bout\s+vec4|fwidth/)
  })
})

function getUniforms(source: string) {
  return [...source.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
}

describe('prisma em ASCII que o cursor sopra', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(ASCII_PARTICLE_VERTEX)).toEqual(expect.arrayContaining(['uPrism', 'uState', 'uGrid', 'uResolution', 'uCell', 'uScatterAmount']))
    expect(getUniforms(ASCII_PARTICLE_FRAGMENT)).toEqual(expect.arrayContaining(['uCell']))
    expect(getUniforms(SCATTER_SIMULATION_FRAGMENT)).toEqual(expect.arrayContaining([
      'uState', 'uGrid', 'uCell', 'uPointer', 'uPointerVelocity', 'uRadius', 'uStrength', 'uReturnRate', 'uDelta', 'uTime',
    ]))
    for (const source of [ASCII_PARTICLE_VERTEX, ASCII_PARTICLE_FRAGMENT, SCATTER_SIMULATION_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
  })

  it('usa os glifos do tecido do login, sem cópia', () => {
    expect(ASCII_PARTICLE_FRAGMENT).toContain('float glyphCoverage(')
  })

  it('não redeclara os atributos que o three já declara no vertex', () => {
    expect(ASCII_PARTICLE_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)|vec2\s+uv/)
  })

  it('desenha cada glifo como ponto do tamanho da célula, deslocado pelo sopro', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('gl_PointSize = uCell')
    expect(ASCII_PARTICLE_FRAGMENT).toContain('gl_PointCoord')
  })
})

describe('leque do espectro em ASCII colorido', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).toEqual(expect.arrayContaining(['uSpectrum', 'uState', 'uGrid', 'uResolution', 'uCell', 'uScatterAmount', 'uGain']))
    expect(getUniforms(SPECTRUM_PARTICLE_FRAGMENT)).toEqual(expect.arrayContaining(['uCell']))
    for (const source of [SPECTRUM_PARTICLE_VERTEX, SPECTRUM_PARTICLE_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(SPECTRUM_PARTICLE_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)|vec2\s+uv/)
  })

  it('usa os mesmos glifos e o mesmo tamanho de célula do prisma', () => {
    expect(SPECTRUM_PARTICLE_FRAGMENT).toContain('float glyphCoverage(')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('gl_PointSize = uCell')
  })
})

describe('glifo empurrado', () => {
  it('continua o mesmo caractere: o fragmento não troca a forma pelo deslocamento', () => {
    for (const source of [ASCII_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_FRAGMENT]) {
      expect(source).toContain('glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow')
    }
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
    expect(FAN_FRAGMENT).not.toMatch(/#version|bout\s+vec4/)
  })
})
