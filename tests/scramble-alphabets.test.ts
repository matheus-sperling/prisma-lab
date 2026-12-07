import { describe, expect, it } from 'vitest'
import { LANDING_STOPS } from '../app/utils/landing-content'
import { PRISM_ALPHABET, SCRAMBLE_ALPHABETS, getScrambleAlphabet, getScrambleDuration } from '../app/utils/scramble-alphabets'

const middleStops = LANDING_STOPS.slice(1, -1)

describe('getScrambleAlphabet', () => {
  it('dá um alfabeto próprio e não vazio a cada parada intermediária da landing', () => {
    for (const stop of middleStops) {
      const alphabet = getScrambleAlphabet(stop.id)
      expect(alphabet).toBe(SCRAMBLE_ALPHABETS[stop.id])
      expect(alphabet.chars.length).toBeGreaterThan(1)
    }
  })

  it('cai no alfabeto do prisma quando a parada não tem alfabeto', () => {
    expect(getScrambleAlphabet('desconhecida')).toBe(PRISM_ALPHABET)
  })

  it('usa só caracteres que a Geist desenha, sem cair numa fonte reserva', () => {
    const isGeistGlyph = (code: number) => code <= 0xFF || (code >= 0x2000 && code <= 0x206F) || code === 0x2191 || code === 0x2193
    for (const alphabet of [PRISM_ALPHABET, ...Object.values(SCRAMBLE_ALPHABETS)]) {
      for (const char of alphabet.chars) expect(isGeistGlyph(char.codePointAt(0)!), `"${char}"`).toBe(true)
    }
  })

  it('só o espectro embaralha com as cores do arco-íris', () => {
    const spectrumIds = Object.entries(SCRAMBLE_ALPHABETS).filter(([, alphabet]) => alphabet.isSpectrum).map(([id]) => id)
    expect(spectrumIds).toEqual(['espectro'])
    expect(PRISM_ALPHABET.isSpectrum).toBe(false)
  })
})

describe('getScrambleDuration', () => {
  it('cresce com o tamanho do texto dentro dos limites', () => {
    expect(getScrambleDuration('Quem fez')).toBeCloseTo(.7, 5)
    expect(getScrambleDuration('Sai um sinal para cada moeda')).toBeGreaterThan(getScrambleDuration('Entra o mercado'))
    expect(getScrambleDuration('x'.repeat(200))).toBe(1.3)
  })
})
