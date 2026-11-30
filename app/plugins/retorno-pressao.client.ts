// Animação de clique em qualquer botão do site: o botão afunda ao apertar, volta com um repique de
// mola ao soltar e uma onda nasce do ponto tocado. Um único ouvinte delegado no documento cobre
// todos os componentes. Anima a propriedade `scale` (separada de `transform`), então não briga com
// a inclinação dos painéis, o GSAP ou o indicador dos controles segmentados.
// Fora do alcance: elementos desabilitados, links no meio do texto e o que estiver dentro de
// [data-pressao=desligado]. [data-pressao=sobreposto] marca botões que, na lista do celular, cobrem a linha
// inteira (position: absolute): ali só a onda aparece, porque afundar encolheria a linha toda.
// [data-pressao=prisma] (itens do menu) troca a onda colorida por uma luz branca seguida de uma volta
// do traço prisma na borda.
import {
  anguloBorda,
  ehTeclaAtivacao,
  MS_LUZ,
  MS_AFUNDAR,
  MS_VOLTAR,
  SELETOR_PRESSAO,
  quadrosPressao,
  atrasoSoltura,
  MS_ATRASO_BORDA,
  MS_BORDA,
  MS_ONDA,
  geometriaOnda,
} from '../utils/pressao'

const MOLA = 'cubic-bezier(.22, 1, .36, 1)'

export default defineNuxtPlugin(() => {
  const emAndamento = new WeakMap<HTMLElement, Animation>()
  const ondas = new WeakMap<HTMLElement, number>()
  let apertado: { elemento: HTMLElement; em: number } | null = null

  function pressionavel(inicio: EventTarget | null): HTMLElement | null {
    if (!(inicio instanceof Element)) return null
    let elemento = inicio.closest<HTMLElement>(SELETOR_PRESSAO)
    // Clique no texto de um checkbox: anima a própria caixa.
    if (!elemento) {
      const controle = inicio.closest('label')?.control
      if (controle instanceof HTMLInputElement && controle.type === 'checkbox') elemento = controle
    }
    if (!elemento || elemento.closest('[data-pressao=desligado]')) return null
    if (elemento.matches(':disabled') || elemento.getAttribute('aria-disabled') === 'true') return null
    // Link no meio de um parágrafo: escalar uma linha de texto só parece um tremor.
    if (getComputedStyle(elemento).display === 'inline') return null
    return elemento
  }

  function tocar(elemento: HTMLElement, quadros: Keyframe[], duracao: number, curva: string, preenchimento: FillMode = 'none') {
    emAndamento.get(elemento)?.cancel()
    const animacao = elemento.animate(quadros, { duration: duracao, easing: curva, fill: preenchimento })
    emAndamento.set(elemento, animacao)
    if (preenchimento === 'none') animacao.finished.then(() => emAndamento.delete(elemento), () => {})
  }

  function onda(elemento: HTMLElement, x: number, y: number) {
    // Campos não têm filhos; a caixa do checkbox só afunda.
    if (elemento instanceof HTMLInputElement) return
    const { tamanho, esquerda, topo } = geometriaOnda(elemento.getBoundingClientRect(), x, y)
    // A onda se posiciona pelo próprio botão: se ele for estático, fica relativo só durante a onda.
    const quantidade = ondas.get(elemento) ?? 0
    if (!quantidade && getComputedStyle(elemento).position === 'static') elemento.style.position = 'relative'
    ondas.set(elemento, quantidade + 1)

    const hospedeiro = document.createElement('span')
    hospedeiro.className = 'pressao-onda'
    hospedeiro.setAttribute('aria-hidden', 'true')
    const frente = document.createElement('span')
    Object.assign(frente.style, { width: `${tamanho}px`, height: `${tamanho}px`, left: `${esquerda}px`, top: `${topo}px` })
    hospedeiro.append(frente)
    elemento.append(hospedeiro)
    const animacoes: Promise<unknown>[] = []
    if (elemento.dataset.pressao === 'prisma') {
      // Itens do menu: luz branca até as bordas e, ao encostar, o traço prisma dá uma volta.
      frente.className = 'pressao-luz'
      animacoes.push(frente.animate(
        [{ transform: 'scale(.12)', opacity: .5 }, { transform: 'scale(1)', opacity: .22, offset: .6 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: MS_LUZ, easing: 'cubic-bezier(.2, .7, .3, 1)' },
      ).finished)
      const borda = document.createElement('span')
      borda.className = 'pressao-borda'
      hospedeiro.append(borda)
      const inicio = anguloBorda(elemento.getBoundingClientRect(), x, y)
      animacoes.push(borda.animate(
        [
          { '--borda-angulo': `${inicio}deg`, opacity: 0 },
          { opacity: 1, offset: .12 },
          { opacity: 1, offset: .7 },
          { '--borda-angulo': `${inicio + 360}deg`, opacity: 0 },
        ],
        { duration: MS_BORDA, delay: MS_ATRASO_BORDA, easing: 'cubic-bezier(.45, .05, .35, 1)', fill: 'backwards' },
      ).finished)
    }
    else {
      // Cada clique começa o espectro do prisma numa cor diferente.
      frente.style.setProperty('--pressao-angulo', `${Math.round(Math.random() * 360)}deg`)
      animacoes.push(frente.animate(
        [{ transform: 'scale(.12) rotate(0deg)', opacity: .32 }, { transform: 'scale(1) rotate(60deg)', opacity: 0 }],
        { duration: MS_ONDA, easing: 'cubic-bezier(.2, .7, .3, 1)' },
      ).finished)
    }
    Promise.allSettled(animacoes).then(() => {
      hospedeiro.remove()
      const restantes = (ondas.get(elemento) ?? 1) - 1
      ondas.set(elemento, restantes)
      if (!restantes && elemento.style.position === 'relative') elemento.style.removeProperty('position')
    })
  }

  const afunda = (elemento: HTMLElement) =>
    elemento.dataset.pressao !== 'sobreposto' || getComputedStyle(elemento).position !== 'absolute'

  function soltar() {
    const atual = apertado
    if (!atual) return
    apertado = null
    const voltar = () => tocar(atual.elemento, quadrosPressao(atual.elemento.offsetWidth).voltar, MS_VOLTAR, MOLA)
    const espera = atrasoSoltura(atual.em, performance.now())
    if (espera) window.setTimeout(voltar, espera)
    else voltar()
  }

  document.addEventListener('pointerdown', (evento) => {
    if (evento.button !== 0 || !evento.isPrimary) return
    const elemento = pressionavel(evento.target)
    if (!elemento) return
    soltar()
    if (afunda(elemento)) {
      apertado = { elemento, em: performance.now() }
      tocar(elemento, quadrosPressao(elemento.offsetWidth).afundar, MS_AFUNDAR, 'cubic-bezier(.2, .8, .2, 1)', 'forwards')
    }
    onda(elemento, evento.clientX, evento.clientY)
  }, { capture: true, passive: true })
  window.addEventListener('pointerup', soltar, { passive: true })
  window.addEventListener('pointercancel', soltar, { passive: true })
  window.addEventListener('blur', soltar)

  document.addEventListener('keydown', (evento) => {
    if (evento.repeat || evento.defaultPrevented) return
    const elemento = pressionavel(evento.target)
    if (!elemento || elemento !== evento.target || !afunda(elemento)) return
    if (!ehTeclaAtivacao(evento.key, elemento.tagName, elemento.getAttribute('role'))) return
    tocar(elemento, quadrosPressao(elemento.offsetWidth).toque, MS_VOLTAR + MS_AFUNDAR, MOLA)
  }, { capture: true })
})
