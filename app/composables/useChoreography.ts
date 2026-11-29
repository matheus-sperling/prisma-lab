// Coreografia de entrada das telas com GSAP: shell no primeiro acesso, cada página ao navegar
// (título palavra a palavra, blocos e conteúdo em cascata, o que está abaixo da dobra entra ao
// rolar) e as telas de acesso. Tudo termina limpando os estilos inline, devolvendo o controle ao
// CSS (inclinação, borda viva, hover). Cliques nunca ficam bloqueados. Com "reduzir movimento"
// nada anima.
import { nextTick } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import { SplitText } from 'gsap/SplitText'
import { EASE_BLOCK, EASE_TEXT, INNER_TARGETS, MAX_ROWS, splitFold, staggerFor } from '../utils/choreography'
import { SURGE_EVENT } from '../utils/candle-fabric/model'

/** Só as propriedades que a coreografia escreve: as variáveis da borda viva (--sx…) ficam. */
const CLEAR = 'opacity,visibility,transform,translate,rotate,scale,filter'
const CONTAINERS = '.page-stack, .detail-layout, .settings-content, .chart-layout, .lower-grid, .live-market-page'

let registered = false
let page: gsap.Context | undefined
let observers: ResizeObserver[] = []

function disconnect() {
  for (const observer of observers) observer.disconnect()
  observers = []
}

function setup(): boolean {
  if (import.meta.server) return false
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, SplitText)
    registered = true
  }
  return !prefersReducedMotion()
}

export function prefersReducedMotion(): boolean {
  return import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Libera a guarda do HTML do servidor ([data-choreo=pending]), que esconde a tela até aqui. */
export function releaseChoreography() {
  if (import.meta.client) delete document.documentElement.dataset.choreo
}

/** Blocos de uma página: filhos dos contêineres de layout, abrindo os contêineres aninhados. */
function collectBlocks(parent: Element): HTMLElement[] {
  const blocks: HTMLElement[] = []
  for (const child of Array.from(parent.children) as HTMLElement[]) {
    if (child.matches('.page-heading, script, style')) continue
    if (child.matches(CONTAINERS)) blocks.push(...collectBlocks(child))
    else blocks.push(child)
  }
  return blocks
}

function innerTargets(blocks: HTMLElement[]): HTMLElement[] {
  return blocks.flatMap(block => [
    ...Array.from(block.querySelectorAll<HTMLElement>(INNER_TARGETS.join(','))),
    ...Array.from(block.querySelectorAll<HTMLElement>('tbody tr')).slice(0, MAX_ROWS),
  ])
}

/** Painéis com inclinação ([data-tilt]) só ganham opacidade: o transform é do CSS. */
function moving(blocks: HTMLElement[]) { return blocks.filter(block => !block.hasAttribute('data-tilt')) }
function still(blocks: HTMLElement[]) { return blocks.filter(block => block.hasAttribute('data-tilt')) }

function addBlocks(tl: gsap.core.Timeline, blocks: HTMLElement[], at: number) {
  if (!blocks.length) return
  const each = staggerFor(blocks.length)
  const order = new Map(blocks.map((block, index) => [block, index * each]))
  const slide = moving(blocks)
  const fade = still(blocks)
  for (const block of slide) tl.from(block, { autoAlpha: 0, y: 18, duration: .55, clearProps: CLEAR }, at + order.get(block)!)
  for (const block of fade) tl.from(block, { autoAlpha: 0, duration: .5, clearProps: CLEAR }, at + order.get(block)!)
  const inner = innerTargets(blocks)
  if (inner.length) {
    tl.from(inner, { autoAlpha: 0, y: 8, duration: .42, stagger: staggerFor(inner.length, .035, .3), clearProps: CLEAR }, at + .12)
  }
}

/**
 * Título que sobe palavra por palavra por trás de uma máscara. Nunca letra por letra: cada letra
 * vira um bloco solto, a fonte perde o kerning e o título "pula" de forma quando a animação acaba.
 */
function splitTitle(tl: gsap.core.Timeline, title: Element, at: number) {
  const split = SplitText.create(title, { type: 'words', mask: 'words' })
  tl.from(split.words, {
    yPercent: 115,
    duration: .62,
    ease: EASE_TEXT,
    stagger: staggerFor(split.words.length, .045, .25),
    // O Vue volta a ser dono do texto (o título pode mudar depois).
    onComplete: () => split.revert(),
  }, at)
}

export interface EnterOptions {
  /** Segundos antes de começar (ex.: esperar o menu do celular sair da frente). */
  delay?: number
  /** Troca de página: os blocos entram logo junto com o título, sem a área ficar vazia. */
  quick?: boolean
}

/**
 * Entrada da página atual dentro de `root` (o <main> do layout). Com `animate: false` (troca de
 * página pela barra lateral do desktop) nada do que já está na tela some nem reaparece: a página
 * nova surge pronta, e só o que está abaixo da dobra entra ao rolar.
 */
export function enterPage(root: HTMLElement | null, animate = true, { delay = 0, quick = false }: EnterOptions = {}) {
  page?.revert()
  page = undefined
  disconnect()
  if (!root) return
  // Restos da saída da página anterior (ex.: o aviso de erro do layout, que continua na tela).
  const children = Array.from(root.children)
  gsap.killTweensOf(children)
  gsap.set(children, { clearProps: CLEAR })
  if (!setup()) return

  page = gsap.context(() => {
    const { visible, below } = splitFold(collectBlocks(root), block => block.getBoundingClientRect(), window.innerHeight)
    if (animate) {
      const tl = gsap.timeline({ defaults: { ease: EASE_BLOCK }, delay })
      const heading = root.querySelector('.page-heading')
      const eyebrow = heading?.querySelector('.page-eyebrow')
      const title = heading?.querySelector('h1')
      if (eyebrow) tl.from(eyebrow, { autoAlpha: 0, x: -8, duration: .45, clearProps: CLEAR }, 0)
      if (title) splitTitle(tl, title, .04)
      const description = heading?.querySelectorAll(':scope > div > p:not(.page-eyebrow)')
      if (description?.length) tl.from(description, { autoAlpha: 0, y: 8, duration: .45, clearProps: CLEAR }, .16)
      // Ações do cabeçalho (ex.: "Planilha de origem") só aparecem: deslocar um botão não diz nada.
      const actions = heading?.querySelectorAll('.page-actions > *')
      if (actions?.length) tl.from(actions, { autoAlpha: 0, duration: .45, stagger: .05, clearProps: CLEAR }, .2)
      addBlocks(tl, visible, quick ? .06 : .2)
    }
    // Painéis longos de texto (metodologia): as seções que ficam fora da tela entram ao rolar.
    const sections = splitFold(visible.flatMap(block => Array.from(block.querySelectorAll<HTMLElement>(':scope > section'))), section => section.getBoundingClientRect(), window.innerHeight)
    revealOnScroll(root, [...below, ...sections.below])
  }, root)
}

/** Blocos abaixo da dobra: escondidos agora, entram quando chegam na tela. */
function revealOnScroll(root: HTMLElement, blocks: HTMLElement[]) {
  if (!blocks.length) return
  gsap.set(moving(blocks), { autoAlpha: 0, y: 24 })
  gsap.set(still(blocks), { autoAlpha: 0 })
  const reveal = (batch: Element[]) => {
    const elements = batch as HTMLElement[]
    gsap.to(elements, { autoAlpha: 1, y: 0, duration: .6, ease: EASE_BLOCK, stagger: .08, overwrite: true, clearProps: CLEAR })
    const inner = innerTargets(elements)
    if (inner.length) gsap.from(inner, { autoAlpha: 0, y: 8, duration: .42, delay: .12, ease: EASE_BLOCK, stagger: staggerFor(inner.length, .035, .3), clearProps: CLEAR })
  }
  // onLeave/onEnterBack também revelam: um salto de rolagem (âncora) nunca deixa nada escondido.
  ScrollTrigger.batch(blocks, { start: 'top 92%', once: true, onEnter: reveal, onLeave: reveal, onEnterBack: reveal })
  // Dados que chegam depois mudam a altura da página: recalcula as posições.
  let frame = 0
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => ScrollTrigger.refresh())
  })
  resize.observe(root)
  observers.push(resize)
}

/**
 * Conteúdo que chega depois da entrada da página (ex.: Configurações troca o "Carregando…" pelos
 * painéis quando os dados chegam): os blocos de `target` entram em cascata como na entrada, e o
 * que estiver abaixo da dobra entra ao rolar.
 */
export function revealContent(target: HTMLElement | null) {
  if (!target || !setup()) return
  const run = () => {
    const blocks = target.matches(CONTAINERS) ? collectBlocks(target) : [target]
    const { visible, below } = splitFold(blocks, block => block.getBoundingClientRect(), window.innerHeight)
    addBlocks(gsap.timeline({ defaults: { ease: EASE_BLOCK } }), visible, 0)
    revealOnScroll(target, below)
  }
  // Dentro do contexto da página: a próxima navegação desfaz junto.
  if (page) page.add(run)
  else page = gsap.context(run, target)
}

/**
 * Leva a tela até `target` (ex.: "Ver resultado" nos testes históricos, chips "Nesta página") numa
 * rolagem suave, com duração proporcional à distância, parando logo abaixo do topo fixo. Com
 * `reveal` o painel entra subindo em seguida. Rolar com o dedo ou a roda interrompe a animação. Com
 * "reduzir movimento" é um salto.
 */
export function scrollToSection(target: HTMLElement | null, { reveal = true }: { reveal?: boolean } = {}) {
  if (!target) return
  const topbar = document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? 0
  const offset = topbar + 12
  // Blocos que ainda vão entrar ao rolar estão deslocados para baixo: a conta usa a posição final.
  const pending = import.meta.client && registered ? Number(gsap.getProperty(target, 'y')) || 0 : 0
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight
  const y = Math.min(maxScroll, Math.max(0, target.getBoundingClientRect().top - pending + window.scrollY - offset))
  if (!setup()) {
    window.scrollTo({ top: y, behavior: 'instant' })
    return
  }
  const distance = Math.abs(y - window.scrollY)
  gsap.to(window, {
    scrollTo: { y, autoKill: true },
    duration: gsap.utils.clamp(.55, 1.1, .45 + distance / 2400),
    ease: 'power3.inOut',
    overwrite: true,
  })
  if (reveal) gsap.fromTo(target, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: .6, delay: .2, ease: EASE_BLOCK, overwrite: true, clearProps: CLEAR })
}

/**
 * Troca de modo dentro da mesma página (ex.: lista → "Nova estratégia"): o conteúdo atual sai
 * rápido, `change` troca o estado e a página entra de novo como numa navegação (título palavra a
 * palavra, blocos em cascata), já no topo.
 */
export async function switchView(change: () => unknown) {
  const root = import.meta.client ? document.getElementById('conteudo') : null
  if (root && setup()) {
    page?.revert()
    page = undefined
    disconnect()
    await gsap.to(root.querySelectorAll(':scope > :not(.notice)'), { autoAlpha: 0, y: -4, duration: .15, ease: 'power1.in', overwrite: true })
  }
  await change()
  await nextTick()
  if (import.meta.client && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' })
  enterPage(root)
}

/**
 * A página atual vai ser trocada: desfaz a coreografia dela, sem esmaecer nada. Esconder a página
 * antiga antes da nova estar pronta deixava a área de conteúdo vazia por alguns quadros (o "piscar"
 * ao trocar de página pelo menu).
 */
export function leavePage(root: HTMLElement | null) {
  if (!root || !setup()) return
  page?.revert()
  page = undefined
  disconnect()
}

/** Primeiro acesso ao app: barra lateral, topo e rodapé, com a página entrando logo atrás. */
export function enterShell(shell: HTMLElement | null) {
  if (!shell || !setup()) return
  gsap.context(() => {
    const tl = gsap.timeline({ defaults: { ease: EASE_BLOCK, clearProps: CLEAR } })
    const nav = shell.querySelectorAll('.sidebar .sidebar-inner > .brand, .sidebar .nav-group-title, .sidebar .nav-link, .sidebar .user-row')
    if (nav.length) tl.from(nav, { autoAlpha: 0, x: -12, duration: .5, stagger: staggerFor(nav.length, .035, .4) }, 0)
    const top = shell.querySelectorAll('.topbar > *')
    if (top.length) tl.from(top, { autoAlpha: 0, y: -8, duration: .45, stagger: .06 }, .05)
    const footer = shell.querySelector('.app-footer')
    if (footer) tl.from(footer, { autoAlpha: 0, duration: .6 }, .5)
  }, shell)
}

/** Login, convite e erro: cartão, borda holográfica acendendo, título letra a letra e rodapé. */
export function enterAccess(screen: HTMLElement | null): (() => void) | undefined {
  if (!screen || !setup()) {
    releaseChoreography()
    return
  }
  const ctx = gsap.context(() => {
    const tl = gsap.timeline({ defaults: { ease: EASE_BLOCK, clearProps: CLEAR } })
    const card = screen.querySelector('.access-card')
    const veil = screen.querySelector('.access-veil')
    if (veil) tl.from(veil, { autoAlpha: 0, duration: 1 }, 0)
    if (card) tl.from(card, { autoAlpha: 0, y: 26, scale: .97, filter: 'blur(8px)', duration: .85, ease: EASE_TEXT }, .05)
    const rim = screen.querySelector('.access-rim')
    if (rim) tl.from(rim, { autoAlpha: 0, duration: .9, ease: 'power2.inOut' }, .45)
    const brand = screen.querySelector('.access-card > .brand')
    if (brand) tl.from(brand, { autoAlpha: 0, y: 8, duration: .5 }, .25)
    const eyebrow = screen.querySelector('.access-eyebrow')
    if (eyebrow) tl.from(eyebrow, { autoAlpha: 0, x: -8, duration: .45 }, .32)
    const title = screen.querySelector('.access-card h1')
    if (title) splitTitle(tl, title, .36)
    const rest = screen.querySelectorAll('.access-description, .access-actions > *')
    if (rest.length) tl.from(rest, { autoAlpha: 0, y: 10, duration: .5, stagger: .07 }, .55)
    const footer = screen.querySelectorAll('.access-footer > *')
    if (footer.length) tl.from(footer, { autoAlpha: 0, y: 6, duration: .45, stagger: .04 }, .75)
  }, screen)
  releaseChoreography()
  return () => ctx.revert()
}

export interface AccessExit { done: Promise<void>; revert: () => void }

/**
 * "Ignição" ao continuar com o Google: o botão afunda, o tecido solta uma onda de choque a partir
 * do cartão, o conteúdo do cartão sobe e se desfaz, a borda acende e o tecido se fecha numa íris em
 * volta do botão. `done` resolve quando dá para sair da página (nunca depois de ~1,4 s, mesmo com a
 * aba oculta); `revert` devolve a tela ao normal (voltar do Google pelo histórico).
 */
export function leaveAccess(button: HTMLElement | null): AccessExit {
  if (!button || !setup()) return { done: Promise.resolve(), revert: () => {} }
  const screen = button.closest<HTMLElement>('.access-screen')
  const box = button.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  window.dispatchEvent(new CustomEvent(SURGE_EVENT, { detail: { x, y } }))

  let finish!: () => void
  const done = new Promise<void>(resolve => { finish = resolve })
  const timer = window.setTimeout(() => finish(), 1400)
  const ctx = gsap.context(() => {
    const tl = gsap.timeline({ defaults: { ease: EASE_BLOCK }, onComplete: () => finish() })
    tl.to(button, { scale: .955, duration: .09, ease: 'power2.out' }, 0)
      .to(button, { scale: 1, duration: .7, ease: 'elastic.out(1, .4)' }, .09)
    if (!screen) return
    const card = screen.querySelector('.access-card')
    if (card) {
      tl.to(card, { scale: 1.025, duration: .8, ease: EASE_TEXT }, .08)
      // O vidro se desfaz junto com a íris: no fim sobra só o botão.
      tl.to(card, { '--glass': 0, duration: .5, ease: 'power2.in' }, .45)
    }
    const content = screen.querySelectorAll('.access-card > .brand, .access-heading > *')
    if (content.length) tl.to(content, { autoAlpha: 0, y: -14, filter: 'blur(6px)', duration: .42, ease: 'power2.in', stagger: .05 }, .12)
    const others = Array.from(screen.querySelectorAll<HTMLElement>('.access-actions > *')).filter(item => item !== button && !item.contains(button))
    if (others.length) tl.to(others, { autoAlpha: 0, duration: .3 }, .15)
    const rim = screen.querySelector('.access-rim')
    if (rim) tl.to(rim, { filter: 'brightness(2.4) saturate(1.4)', duration: .25, ease: 'power2.out' }, .12).to(rim, { autoAlpha: 0, duration: .35 }, .6)
    const footer = screen.querySelectorAll('.access-footer > *')
    if (footer.length) tl.to(footer, { autoAlpha: 0, y: 6, duration: .3, stagger: .03 }, .3)
    // Íris: o tecido e o véu se fecham num círculo até o botão, que fica sozinho no escuro.
    const backdrop = screen.querySelectorAll('.candle-fabric-host, .access-veil')
    if (backdrop.length) {
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      tl.fromTo(backdrop,
        { clipPath: `circle(${radius.toFixed(0)}px at ${x.toFixed(0)}px ${y.toFixed(0)}px)` },
        { clipPath: `circle(0px at ${x.toFixed(0)}px ${y.toFixed(0)}px)`, duration: .55, ease: 'power3.in' }, .4)
    }
  }, screen ?? button)
  return {
    done: done.then(() => window.clearTimeout(timer)),
    revert: () => { window.clearTimeout(timer); ctx.revert() },
  }
}
