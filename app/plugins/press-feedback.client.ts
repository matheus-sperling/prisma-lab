// Animação de clique em qualquer botão do site: o botão afunda ao apertar, volta com um repique de
// mola ao soltar e uma onda nasce do ponto tocado. Um único ouvinte delegado no documento cobre
// todos os componentes. Anima a propriedade `scale` (separada de `transform`), então não briga com
// a inclinação dos painéis, o GSAP ou o indicador dos controles segmentados.
// Fora do alcance: elementos desabilitados, links no meio do texto e o que estiver dentro de
// [data-press=off]. [data-press=overlay] marca botões que, na lista do celular, cobrem a linha
// inteira (position: absolute): ali só a onda aparece, porque afundar encolheria a linha toda.
// [data-press=prism] (itens do menu) troca a onda colorida por uma luz branca seguida de uma volta
// do traço prisma na borda.
// Com "reduzir movimento" nada anima.
import {
  edgeAngle,
  isActivationKey,
  LIGHT_MS,
  PRESS_IN,
  PRESS_IN_MS,
  PRESS_OUT,
  PRESS_OUT_MS,
  PRESS_SELECTOR,
  PRESS_TAP,
  releaseDelay,
  RIM_DELAY_MS,
  RIM_MS,
  RIPPLE_MS,
  rippleGeometry,
} from '../utils/press'

const SPRING = 'cubic-bezier(.22, 1, .36, 1)'

export default defineNuxtPlugin(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const running = new WeakMap<HTMLElement, Animation>()
  const ripples = new WeakMap<HTMLElement, number>()
  let pressed: { element: HTMLElement; at: number } | null = null

  function pressable(start: EventTarget | null): HTMLElement | null {
    if (!(start instanceof Element)) return null
    let element = start.closest<HTMLElement>(PRESS_SELECTOR)
    // Clique no texto de um checkbox: anima a própria caixa.
    if (!element) {
      const control = start.closest('label')?.control
      if (control instanceof HTMLInputElement && control.type === 'checkbox') element = control
    }
    if (!element || element.closest('[data-press=off]')) return null
    if (element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true') return null
    // Link no meio de um parágrafo: escalar uma linha de texto só parece um tremor.
    if (getComputedStyle(element).display === 'inline') return null
    return element
  }

  function play(element: HTMLElement, keyframes: Keyframe[], duration: number, easing: string, fill: FillMode = 'none') {
    running.get(element)?.cancel()
    const animation = element.animate(keyframes, { duration, easing, fill })
    running.set(element, animation)
    if (fill === 'none') animation.finished.then(() => running.delete(element), () => {})
  }

  function ripple(element: HTMLElement, x: number, y: number) {
    // Campos não têm filhos; a caixa do checkbox só afunda.
    if (element instanceof HTMLInputElement) return
    const { size, left, top } = rippleGeometry(element.getBoundingClientRect(), x, y)
    // A onda se posiciona pelo próprio botão: se ele for estático, fica relativo só durante a onda.
    const count = ripples.get(element) ?? 0
    if (!count && getComputedStyle(element).position === 'static') element.style.position = 'relative'
    ripples.set(element, count + 1)

    const host = document.createElement('span')
    host.className = 'press-ripple'
    host.setAttribute('aria-hidden', 'true')
    const wave = document.createElement('span')
    Object.assign(wave.style, { width: `${size}px`, height: `${size}px`, left: `${left}px`, top: `${top}px` })
    host.append(wave)
    element.append(host)
    const animations: Promise<unknown>[] = []
    if (element.dataset.press === 'prism') {
      // Itens do menu: luz branca até as bordas e, ao encostar, o traço prisma dá uma volta.
      wave.className = 'press-light'
      animations.push(wave.animate(
        [{ transform: 'scale(.12)', opacity: .5 }, { transform: 'scale(1)', opacity: .22, offset: .6 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: LIGHT_MS, easing: 'cubic-bezier(.2, .7, .3, 1)' },
      ).finished)
      const rim = document.createElement('span')
      rim.className = 'press-rim'
      host.append(rim)
      const start = edgeAngle(element.getBoundingClientRect(), x, y)
      animations.push(rim.animate(
        [
          { '--rim-angle': `${start}deg`, opacity: 0 },
          { opacity: 1, offset: .12 },
          { opacity: 1, offset: .7 },
          { '--rim-angle': `${start + 360}deg`, opacity: 0 },
        ],
        { duration: RIM_MS, delay: RIM_DELAY_MS, easing: 'cubic-bezier(.45, .05, .35, 1)', fill: 'backwards' },
      ).finished)
    }
    else {
      // Cada clique começa o espectro do prisma numa cor diferente.
      wave.style.setProperty('--press-angle', `${Math.round(Math.random() * 360)}deg`)
      animations.push(wave.animate(
        [{ transform: 'scale(.12) rotate(0deg)', opacity: .32 }, { transform: 'scale(1) rotate(60deg)', opacity: 0 }],
        { duration: RIPPLE_MS, easing: 'cubic-bezier(.2, .7, .3, 1)' },
      ).finished)
    }
    Promise.allSettled(animations).then(() => {
      host.remove()
      const remaining = (ripples.get(element) ?? 1) - 1
      ripples.set(element, remaining)
      if (!remaining && element.style.position === 'relative') element.style.removeProperty('position')
    })
  }

  const sinks = (element: HTMLElement) =>
    element.dataset.press !== 'overlay' || getComputedStyle(element).position !== 'absolute'

  function release() {
    const current = pressed
    if (!current) return
    pressed = null
    const back = () => play(current.element, PRESS_OUT, PRESS_OUT_MS, SPRING)
    const wait = releaseDelay(current.at, performance.now())
    if (wait) window.setTimeout(back, wait)
    else back()
  }

  document.addEventListener('pointerdown', (event) => {
    if (reduced.matches || event.button !== 0 || !event.isPrimary) return
    const element = pressable(event.target)
    if (!element) return
    release()
    if (sinks(element)) {
      pressed = { element, at: performance.now() }
      play(element, PRESS_IN, PRESS_IN_MS, 'cubic-bezier(.2, .8, .2, 1)', 'forwards')
    }
    ripple(element, event.clientX, event.clientY)
  }, { capture: true, passive: true })
  window.addEventListener('pointerup', release, { passive: true })
  window.addEventListener('pointercancel', release, { passive: true })
  window.addEventListener('blur', release)

  document.addEventListener('keydown', (event) => {
    if (reduced.matches || event.repeat || event.defaultPrevented) return
    const element = pressable(event.target)
    if (!element || element !== event.target || !sinks(element)) return
    if (!isActivationKey(event.key, element.tagName, element.getAttribute('role'))) return
    play(element, PRESS_TAP, PRESS_OUT_MS + PRESS_IN_MS, SPRING)
  }, { capture: true })
})
