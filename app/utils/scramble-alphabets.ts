// Alfabetos do scramble ASCII da landing: cada parada decodifica o título com o ruído da sua cena
// (a luz chegando, os glifos do prisma, o espectro, os números do teste, os bits da autoria).
// Só caracteres que a Geist desenha (Latin-1, U+2000–206F, ↑ e ↓): os de bloco (░▒▓█) e os
// triângulos (▲▼) caem numa fonte reserva e saem como uma barra fina.

export interface ScrambleAlphabet {
  /** Caracteres sorteados enquanto o texto não se decodificou. */
  chars: string
  /** Enquanto embaralha, o título ganha as cores do arco-íris. */
  isSpectrum: boolean
}

/** Os mesmos traços do prisma em ASCII (ponto, traço, cruz e estrela): reserva e botões. */
export const PRISM_ALPHABET: ScrambleAlphabet = { chars: '+×*·-', isSpectrum: false }

/** Chaveado pelo `id` das paradas de LANDING_STOPS. */
export const SCRAMBLE_ALPHABETS: Readonly<Record<string, ScrambleAlphabet>> = {
  luz: { chars: "·:.'", isSpectrum: false },
  prisma: PRISM_ALPHABET,
  espectro: { chars: '|¦/\\', isSpectrum: true },
  teste: { chars: '0123456789↑↓%.', isSpectrum: false },
  autoria: { chars: '01', isSpectrum: false },
}

export const getScrambleAlphabet = (stopId: string): ScrambleAlphabet => SCRAMBLE_ALPHABETS[stopId] ?? PRISM_ALPHABET

const MIN_SCRAMBLE_SECONDS = .7
const MAX_SCRAMBLE_SECONDS = 1.3

/** Segundos para decodificar `text`: textos longos demoram um pouco mais, sem arrastar. */
export const getScrambleDuration = (text: string): number =>
  Math.min(MAX_SCRAMBLE_SECONDS, Math.max(MIN_SCRAMBLE_SECONDS, .5 + text.length * .025))
