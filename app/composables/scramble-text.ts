// Scramble ASCII da landing (ScrambleTextPlugin do GSAP). O título real nunca muda: uma camada de
// ruído por cima ([data-scramble-noise], aria-hidden) é que embaralha, então a caixa do título não
// pula e o leitor de tela sempre lê o texto certo.
import { gsap } from 'gsap'
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin'
import { getScrambleDuration, type ScrambleAlphabet } from '~/utils/scramble-alphabets'

const HOVER_SCRAMBLE_SECONDS = .4

let isRegistered = false

function prepare(): boolean {
  if (import.meta.server) return false
  if (!isRegistered) {
    gsap.registerPlugin(ScrambleTextPlugin)
    isRegistered = true
  }
  return true
}

const titleTimelines = new WeakMap<HTMLElement, gsap.core.Timeline>()

/**
 * Decodifica o título: a camada de ruído parte do alfabeto da parada e trava letra a letra no
 * texto real; no fim ela some e o texto real volta a aparecer. O ruído anda palavra por palavra,
 * com os espaços de verdade e cada palavra na largura da palavra real: assim as quebras de linha
 * são as do título e o ruído nunca vira uma tripa sem espaço que estoura a caixa.
 */
export function scrambleTitle(title: HTMLElement, alphabet: ScrambleAlphabet) {
  const noise = title.querySelector<HTMLElement>('[data-scramble-noise]')
  const text = title.querySelector<HTMLElement>('[data-scramble-text]')?.textContent?.trim()
  if (!noise || !text || !prepare()) return
  titleTimelines.get(title)?.kill()
  const words = composeNoiseWords(noise, text)
  title.classList.add('is-scrambling')
  const finish = () => title.classList.remove('is-scrambling')
  const totalSeconds = getScrambleDuration(text)
  const timeline = gsap.timeline({ onComplete: finish, onInterrupt: finish })
  let offset = 0
  for (const word of words) {
    const wordText = word.textContent ?? ''
    // As palavras entram da esquerda para a direita, como se o título inteiro se decodificasse.
    const delay = totalSeconds * .5 * offset / text.length
    offset += wordText.length + 1
    timeline.to(word, {
      duration: totalSeconds - delay,
      ease: 'none',
      scrambleText: { text: wordText, chars: alphabet.chars, revealDelay: .15, speed: .5 },
    }, delay)
  }
  titleTimelines.set(title, timeline)
}

/** Remonta a camada de ruído com uma `<span>` por palavra, travada na largura que a palavra real ocupa. */
function composeNoiseWords(noise: HTMLElement, text: string): HTMLElement[] {
  const words = text.split(/\s+/).map((word) => {
    const span = document.createElement('span')
    span.className = 'landing-title-noise-word'
    span.textContent = word
    return span
  })
  noise.replaceChildren(...words.flatMap((word, index) => index ? [document.createTextNode(' '), word] : [word]))
  // A camada de ruído tem a largura e o estilo do título, então cada palavra mede o mesmo que a real.
  const widths = words.map(word => word.getBoundingClientRect().width)
  words.forEach((word, index) => { word.style.width = `${widths[index]}px` })
  return words
}

/**
 * Embaralha o rótulo ([data-scramble-label]) de um botão quando o cursor entra, com a largura
 * travada para o botão não pular. Devolve a função que desliga.
 */
export function bindHoverScramble(element: HTMLElement | null | undefined, alphabet: ScrambleAlphabet): () => void {
  const label = element?.querySelector<HTMLElement>('[data-scramble-label]')
  if (!element || !label || !prepare()) return () => {}
  const text = label.textContent ?? ''
  const handleEnter = () => {
    label.style.minWidth = `${label.getBoundingClientRect().width}px`
    gsap.to(label, {
      duration: HOVER_SCRAMBLE_SECONDS,
      ease: 'none',
      overwrite: true,
      scrambleText: { text, chars: alphabet.chars, speed: .6 },
      onComplete: () => { label.style.minWidth = '' },
    })
  }
  element.addEventListener('mouseenter', handleEnter)
  return () => {
    element.removeEventListener('mouseenter', handleEnter)
    gsap.killTweensOf(label)
    label.textContent = text
    label.style.minWidth = ''
  }
}
