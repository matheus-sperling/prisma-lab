// Animação de clique em qualquer botão do site: o botão afunda ao apertar, volta com um repique de
// mola ao soltar e uma onda nasce do ponto tocado. Um único ouvinte delegado no documento cobre
// todos os componentes. Anima a propriedade `scale` (separada de `transform`), então não briga com
// a inclinação dos painéis, o GSAP ou o indicador dos controles segmentados.
// Fora do alcance: elementos desabilitados, links no meio do texto e o que estiver dentro de
// [data-press=off]. [data-press=overlay] marca botões que, na lista do celular, cobrem a linha
// inteira (position: absolute): ali só a onda aparece, porque afundar encolheria a linha toda.
// [data-press=prism] (itens do menu) troca a onda colorida por uma luz branca seguida de uma volta
// do traço prisma na borda.
import {
  getBorderAngle,
  isActivationKey,
  LIGHT_MS,
  PRESS_IN_MS,
  PRESS_OUT_MS,
  PRESS_SELECTOR,
  getPressKeyframes,
  getReleaseDelay,
  BORDER_DELAY_MS,
  BORDER_MS,
  RIPPLE_MS,
  getRippleGeometry,
} from '../utils/press'

const SPRING_EASING = 'cubic-bezier(.22, 1, .36, 1)'

export default defineNuxtPlugin(() => {
  const runningAnimations = new WeakMap<HTMLElement, Animation>()
  const ripples = new WeakMap<HTMLElement, number>()
  let pressed: { element: HTMLElement; at: number } | null = null

  function getPressable(origin: EventTarget | null): HTMLElement | null {
    if (!(origin instanceof Element)) return null
    let element = origin.closest<HTMLElement>(PRESS_SELECTOR)
    // Clique no texto de um checkbox: anima a própria caixa.
    if (!element) {
      const control = origin.closest('label')?.control
      if (control instanceof HTMLInputElement && control.type === 'checkbox') element = control
    }
    if (!element || element.closest('[data-press=off]')) return null
    if (element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true') return null
    // Link no meio de um parágrafo: escalar uma linha de texto só parece um tremor.
    if (getComputedStyle(element).display === 'inline') return null
    return element
  }

  function play(element: HTMLElement, keyframes: Keyframe[], duration: number, easing: string, fill: FillMode = 'none') {
    runningAnimations.get(element)?.cancel()
    const animation = element.animate(keyframes, { duration, easing, fill })
    runningAnimations.set(element, animation)
    if (fill === 'none') animation.finished.then(() => runningAnimations.delete(element), () => {})
  }

  function addRipple(element: HTMLElement, x: number, y: number) {
    // Campos não têm filhos; a caixa do checkbox só afunda.
    if (element instanceof HTMLInputElement) return
    const { size, left, top } = getRippleGeometry(element.getBoundingClientRect(), x, y)
    // A onda se posiciona pelo próprio botão: se ele for estático, fica relativo só durante a onda.
    const quantity = ripples.get(element) ?? 0
    if (!quantity && getComputedStyle(element).position === 'static') element.style.position = 'relative'
    ripples.set(element, quantity + 1)

    const host = document.createElement('span')
    host.className = 'press-ripple'
    host.setAttribute('aria-hidden', 'true')
    const front = document.createElement('span')
    Object.assign(front.style, { width: `${size}px`, height: `${size}px`, left: `${left}px`, top: `${top}px` })
    host.append(front)
    element.append(host)
    const animations: Promise<unknown>[] = []
    if (element.dataset.press === 'prism') {
      // Itens do menu: luz branca até as bordas e, ao encostar, o traço prisma dá uma volta.
      front.className = 'press-light'
      animations.push(front.animate(
        [{ transform: 'scale(.12)', opacity: .5 }, { transform: 'scale(1)', opacity: .22, offset: .6 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: LIGHT_MS, easing: 'cubic-bezier(.2, .7, .3, 1)' },
      ).finished)
      const border = document.createElement('span')
      border.className = 'press-border'
      host.append(border)
      const origin = getBorderAngle(element.getBoundingClientRect(), x, y)
      animations.push(border.animate(
        [
          { '--border-angle': `${origin}deg`, opacity: 0 },
          { opacity: 1, offset: .12 },
          { opacity: 1, offset: .7 },
          { '--border-angle': `${origin + 360}deg`, opacity: 0 },
        ],
        { duration: BORDER_MS, delay: BORDER_DELAY_MS, easing: 'cubic-bezier(.45, .05, .35, 1)', fill: 'backwards' },
      ).finished)
    }
    else {
      // Cada clique começa o espectro do prisma numa cor diferente.
      front.style.setProperty('--press-angle', `${Math.round(Math.random() * 360)}deg`)
      animations.push(front.animate(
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

  const canPressIn = (element: HTMLElement) =>
    element.dataset.press !== 'overlay' || getComputedStyle(element).position !== 'absolute'

  function release() {
    const current = pressed
    if (!current) return
    pressed = null
    const pressOut = () => play(current.element, getPressKeyframes(current.element.offsetWidth).pressOut, PRESS_OUT_MS, SPRING_EASING)
    const wait = getReleaseDelay(current.at, performance.now())
    if (wait) window.setTimeout(pressOut, wait)
    else pressOut()
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return
    const element = getPressable(event.target)
    if (!element) return
    release()
    if (canPressIn(element)) {
      pressed = { element, at: performance.now() }
      play(element, getPressKeyframes(element.offsetWidth).pressIn, PRESS_IN_MS, 'cubic-bezier(.2, .8, .2, 1)', 'forwards')
    }
    addRipple(element, event.clientX, event.clientY)
  }, { capture: true, passive: true })
  window.addEventListener('pointerup', release, { passive: true })
  window.addEventListener('pointercancel', release, { passive: true })
  window.addEventListener('blur', release)

  document.addEventListener('keydown', (event) => {
    if (event.repeat || event.defaultPrevented) return
    const element = getPressable(event.target)
    if (!element || element !== event.target || !canPressIn(element)) return
    if (!isActivationKey(event.key, element.tagName, element.getAttribute('role'))) return
    play(element, getPressKeyframes(element.offsetWidth).tap, PRESS_OUT_MS + PRESS_IN_MS, SPRING_EASING)
  }, { capture: true })
})
