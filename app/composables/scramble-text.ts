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

/**
 * Decodifica o título: a camada de ruído parte do alfabeto da parada e trava letra a letra no
 * texto real; no fim ela some e o texto real volta a aparecer.
 */
export function scrambleTitle(title: HTMLElement, alphabet: ScrambleAlphabet) {
  const noise = title.querySelector<HTMLElement>('[data-scramble-noise]')
  const text = title.querySelector<HTMLElement>('[data-scramble-text]')?.textContent?.trim()
  if (!noise || !text || !prepare()) return
  title.classList.add('is-scrambling')
  title.classList.toggle('is-spectrum', alphabet.isSpectrum)
  const finish = () => title.classList.remove('is-scrambling', 'is-spectrum')
  gsap.to(noise, {
    duration: getScrambleDuration(text),
    ease: 'none',
    overwrite: true,
    scrambleText: { text, chars: alphabet.chars, revealDelay: .15, speed: .5 },
    onComplete: finish,
    onInterrupt: finish,
  })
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
