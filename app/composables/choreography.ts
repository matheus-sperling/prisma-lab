// Coreografia de entrada das telas com GSAP: shell no primeiro acesso, cada página ao navegar
// (título palavra a palavra, blocos e conteúdo em cascata, o que está abaixo da dobra entra ao
// rolar) e as telas de acesso. Tudo termina limpando os estilos inline, devolvendo o controle ao
// CSS (inclinação, borda viva, hover). Cliques nunca ficam bloqueados. A coreografia roda sempre,
// mesmo com "reduzir movimento" ligado no aparelho (decisão do projeto).
import { nextTick } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import { SplitText } from 'gsap/SplitText'
import { BLOCK_EASE, TEXT_EASE, INNER_TARGETS, MAX_STAGGERED_ROWS, splitAtFold, getStaggerInterval } from '../utils/choreography-timing'
import { SHOCKWAVE_EVENT } from '../utils/candle-fabric/model'

/** Só as propriedades que a coreografia escreve: as variáveis da borda viva (--light-x…) ficam. */
const CLEARED_PROPS = 'opacity,visibility,transform,translate,rotate,scale,filter'
const CONTAINERS = '.page-stack, .detail-layout, .settings-content, .chart-layout, .bottom-grid, .live-market-page'

let isRegistered = false
let pageContext: gsap.Context | undefined
let observers: ResizeObserver[] = []

function disconnectObservers() {
  for (const observer of observers) observer.disconnect()
  observers = []
}

function prepare(): boolean {
  if (import.meta.server) return false
  if (!isRegistered) {
    gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, SplitText)
    isRegistered = true
  }
  return true
}

/** Libera a guarda do HTML do servidor ([data-choreography=pending]), que esconde a tela até aqui. */
export function releaseChoreography() {
  if (import.meta.client) delete document.documentElement.dataset.choreography
}

/** Blocos de uma página: filhos dos contêineres de layout, abrindo os contêineres aninhados. */
function collectBlocks(parent: Element): HTMLElement[] {
  const blocks: HTMLElement[] = []
  for (const child of Array.from(parent.children) as HTMLElement[]) {
    if (child.matches('.page-header, script, style')) continue
    if (child.matches(CONTAINERS)) blocks.push(...collectBlocks(child))
    else blocks.push(child)
  }
  return blocks
}

function getInnerTargets(blocks: HTMLElement[]): HTMLElement[] {
  return blocks.flatMap(block => [
    ...Array.from(block.querySelectorAll<HTMLElement>(INNER_TARGETS.join(','))),
    ...Array.from(block.querySelectorAll<HTMLElement>('tbody tr')).slice(0, MAX_STAGGERED_ROWS),
  ])
}

/** Painéis com inclinação ([data-tilt]) só ganham opacidade: o transform é do CSS. */
function getMovableBlocks(blocks: HTMLElement[]) { return blocks.filter(block => !block.hasAttribute('data-tilt')) }
function getStaticBlocks(blocks: HTMLElement[]) { return blocks.filter(block => block.hasAttribute('data-tilt')) }

function addBlocks(timeline: gsap.core.Timeline, blocks: HTMLElement[], at: number) {
  if (!blocks.length) return
  const each = getStaggerInterval(blocks.length)
  const order = new Map(blocks.map((block, index) => [block, index * each]))
  const movableBlocks = getMovableBlocks(blocks)
  const fadingBlocks = getStaticBlocks(blocks)
  for (const block of movableBlocks) timeline.from(block, { autoAlpha: 0, y: 18, duration: .55, clearProps: CLEARED_PROPS }, at + order.get(block)!)
  for (const block of fadingBlocks) timeline.from(block, { autoAlpha: 0, duration: .5, clearProps: CLEARED_PROPS }, at + order.get(block)!)
  const innerTargets = getInnerTargets(blocks)
  if (innerTargets.length) {
    timeline.from(innerTargets, { autoAlpha: 0, y: 8, duration: .42, stagger: getStaggerInterval(innerTargets.length, .035, .3), clearProps: CLEARED_PROPS }, at + .12)
  }
}

/**
 * Título que sobe palavra por palavra por trás de uma máscara. Nunca letra por letra: cada letra
 * vira um bloco solto, a fonte perde o kerning e o título "pula" de forma quando a animação acaba.
 */
function splitTitle(timeline: gsap.core.Timeline, title: Element, at: number) {
  const split = SplitText.create(title, { type: 'words', mask: 'words' })
  timeline.from(split.words, {
    yPercent: 115,
    duration: .62,
    ease: TEXT_EASE,
    stagger: getStaggerInterval(split.words.length, .045, .25),
    // O Vue volta a ser dono do texto (o título pode mudar depois).
    onComplete: () => split.revert(),
  }, at)
}

export interface EnterOptions {
  /** Segundos antes de começar (ex.: esperar o menu do celular sair da frente). */
  delay?: number
  /** Troca de página: os blocos entram logo junto com o título, sem a área ficar vazia. */
  fastEma?: boolean
}

/**
 * Entrada da página atual dentro de `root` (o <main> do layout). Com `animate: false` nada do que
 * já está na tela some nem reaparece: a página surge pronta, e só o que está abaixo da dobra entra
 * ao rolar.
 */
export function enterPage(root: HTMLElement | null, shouldAnimate = true, { delay = 0, fastEma = false }: EnterOptions = {}) {
  pageContext?.revert()
  pageContext = undefined
  disconnectObservers()
  if (!root) return
  // Restos da saída da página anterior (ex.: o aviso de erro do layout, que continua na tela).
  const children = Array.from(root.children)
  gsap.killTweensOf(children)
  gsap.set(children, { clearProps: CLEARED_PROPS })
  if (!prepare()) return

  pageContext = gsap.context(() => {
    const { visible, below } = splitAtFold(collectBlocks(root), block => block.getBoundingClientRect(), window.innerHeight)
    if (shouldAnimate) {
      const timeline = gsap.timeline({ defaults: { ease: BLOCK_EASE }, delay })
      const header = root.querySelector('.page-header')
      const eyebrow = header?.querySelector('.page-eyebrow')
      const title = header?.querySelector('h1')
      if (eyebrow) timeline.from(eyebrow, { autoAlpha: 0, x: -8, duration: .45, clearProps: CLEARED_PROPS }, 0)
      if (title) splitTitle(timeline, title, .04)
      const description = header?.querySelectorAll(':scope > div > p:not(.page-eyebrow)')
      if (description?.length) timeline.from(description, { autoAlpha: 0, y: 8, duration: .45, clearProps: CLEARED_PROPS }, .16)
      // Ações do cabeçalho (ex.: "Planilha de origem") só aparecem: deslocar um botão não diz nada.
      const actions = header?.querySelectorAll('.page-actions > *')
      if (actions?.length) timeline.from(actions, { autoAlpha: 0, duration: .45, stagger: .05, clearProps: CLEARED_PROPS }, .2)
      addBlocks(timeline, visible, fastEma ? .06 : .2)
    }
    // Painéis longos de texto (metodologia): as seções que ficam fora da tela entram ao rolar.
    const sections = splitAtFold(visible.flatMap(block => Array.from(block.querySelectorAll<HTMLElement>(':scope > section'))), section => section.getBoundingClientRect(), window.innerHeight)
    revealOnScroll(root, [...below, ...sections.below])
  }, root)
}

/** Blocos abaixo da dobra: escondidos agora, entram quando chegam na tela. */
function revealOnScroll(root: HTMLElement, blocks: HTMLElement[]) {
  if (!blocks.length) return
  gsap.set(getMovableBlocks(blocks), { autoAlpha: 0, y: 24 })
  gsap.set(getStaticBlocks(blocks), { autoAlpha: 0 })
  const reveal = (batch: Element[]) => {
    const elements = batch as HTMLElement[]
    gsap.to(elements, { autoAlpha: 1, y: 0, duration: .6, ease: BLOCK_EASE, stagger: .08, overwrite: true, clearProps: CLEARED_PROPS })
    const innerTargets = getInnerTargets(elements)
    if (innerTargets.length) gsap.from(innerTargets, { autoAlpha: 0, y: 8, duration: .42, delay: .12, ease: BLOCK_EASE, stagger: getStaggerInterval(innerTargets.length, .035, .3), clearProps: CLEARED_PROPS })
  }
  // onLeave/onEnterBack também revelam: um salto de rolagem (âncora) nunca deixa nada escondido.
  ScrollTrigger.batch(blocks, { start: 'top 92%', once: true, onEnter: reveal, onLeave: reveal, onEnterBack: reveal })
  // Dados que chegam depois mudam a altura da página: recalcula as posições.
  let frame = 0
  const resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => ScrollTrigger.refresh())
  })
  resizeObserver.observe(root)
  observers.push(resizeObserver)
}

/**
 * Conteúdo que chega depois da entrada da página (ex.: Configurações troca o "Carregando…" pelos
 * painéis quando os dados chegam): os blocos de `target` entram em cascata como na entrada, e o
 * que estiver abaixo da dobra entra ao rolar.
 */
export function revealContent(target: HTMLElement | null) {
  if (!target || !prepare()) return
  const run = () => {
    const blocks = target.matches(CONTAINERS) ? collectBlocks(target) : [target]
    const { visible, below } = splitAtFold(blocks, block => block.getBoundingClientRect(), window.innerHeight)
    addBlocks(gsap.timeline({ defaults: { ease: BLOCK_EASE } }), visible, 0)
    revealOnScroll(target, below)
  }
  // Dentro do contexto da página: a próxima navegação desfaz junto.
  if (pageContext) pageContext.add(run)
  else pageContext = gsap.context(run, target)
}

/**
 * Leva a tela até `target` (ex.: "Ver resultado" nos testes históricos, chips "Nesta página") numa
 * rolagem suave, com duração proporcional à distância, parando logo abaixo do topo fixo. Com
 * `revelar` o painel entra subindo em seguida. Rolar com o dedo ou a roda interrompe a animação.
 */
export function scrollToSection(
  target: HTMLElement | null,
  { reveal = true, onArrive, onInterrupt }: { reveal?: boolean; onArrive?: () => void; onInterrupt?: () => void } = {},
) {
  if (!target) return
  const topBarHeight = document.querySelector<HTMLElement>('.top-bar')?.offsetHeight ?? 0
  const offset = topBarHeight + 12
  // Blocos que ainda vão entrar ao rolar estão deslocados para baixo: a conta usa a posição final.
  const pending = import.meta.client && isRegistered ? Number(gsap.getProperty(target, 'y')) || 0 : 0
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight
  const y = Math.min(maxScroll, Math.max(0, target.getBoundingClientRect().top - pending + window.scrollY - offset))
  prepare()
  const distance = Math.abs(y - window.scrollY)
  gsap.to(window, {
    // onAutoKill: a própria pessoa rolou no meio do caminho (outro clique que substitui esta
    // rolagem não conta).
    scrollTo: { y, autoKill: true, onAutoKill: onInterrupt },
    duration: gsap.utils.clamp(.55, 1.1, .45 + distance / 2400),
    ease: 'power3.inOut',
    overwrite: true,
    onComplete: onArrive,
  })
  if (reveal) gsap.fromTo(target, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: .6, delay: .2, ease: BLOCK_EASE, overwrite: true, clearProps: CLEARED_PROPS })
}

/**
 * Troca de modo dentro da mesma página (ex.: lista → "Nova estratégia"): o conteúdo atual sai
 * rápido, `change` troca o estado e a página entra de novo como numa navegação (título palavra a
 * palavra, blocos em cascata), já no topo.
 */
export async function switchView(change: () => unknown) {
  const root = import.meta.client ? document.getElementById('content') : null
  if (root && prepare()) {
    pageContext?.revert()
    pageContext = undefined
    disconnectObservers()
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
  if (!root || !prepare()) return
  pageContext?.revert()
  pageContext = undefined
  disconnectObservers()
}

/** Primeiro acesso ao app: barra lateral, topo e rodapé, com a página entrando logo atrás. */
export function enterShell(shell: HTMLElement | null) {
  if (!shell || !prepare()) return
  gsap.context(() => {
    const timeline = gsap.timeline({ defaults: { ease: BLOCK_EASE, clearProps: CLEARED_PROPS } })
    const navigation = shell.querySelectorAll('.sidebar .sidebar-inner > .brand, .sidebar .navigation-group-title, .sidebar .navigation-item, .sidebar .user-row')
    if (navigation.length) timeline.from(navigation, { autoAlpha: 0, x: -12, duration: .5, stagger: getStaggerInterval(navigation.length, .035, .4) }, 0)
    const top = shell.querySelectorAll('.top-bar > *')
    if (top.length) timeline.from(top, { autoAlpha: 0, y: -8, duration: .45, stagger: .06 }, .05)
    const footer = shell.querySelector('.app-footer')
    if (footer) timeline.from(footer, { autoAlpha: 0, duration: .6 }, .5)
  }, shell)
}

/** Login, convite e erro: cartão, borda holográfica acendendo, título letra a letra e rodapé. */
export function enterAccessScreen(screen: HTMLElement | null): (() => void) | undefined {
  if (!screen || !prepare()) {
    releaseChoreography()
    return
  }
  const context = gsap.context(() => {
    const timeline = gsap.timeline({ defaults: { ease: BLOCK_EASE, clearProps: CLEARED_PROPS } })
    const card = screen.querySelector('.access-card')
    const veil = screen.querySelector('.access-veil')
    if (veil) timeline.from(veil, { autoAlpha: 0, duration: 1 }, 0)
    if (card) timeline.from(card, { autoAlpha: 0, y: 26, scale: .97, filter: 'blur(8px)', duration: .85, ease: TEXT_EASE }, .05)
    const border = screen.querySelector('.access-border')
    if (border) timeline.from(border, { autoAlpha: 0, duration: .9, ease: 'power2.inOut' }, .45)
    const brand = screen.querySelector('.access-card > .brand')
    if (brand) timeline.from(brand, { autoAlpha: 0, y: 8, duration: .5 }, .25)
    const eyebrow = screen.querySelector('.access-eyebrow')
    if (eyebrow) timeline.from(eyebrow, { autoAlpha: 0, x: -8, duration: .45 }, .32)
    const title = screen.querySelector('.access-card .access-title')
    if (title) splitTitle(timeline, title, .36)
    const rest = screen.querySelectorAll('.access-description, .access-actions > *')
    if (rest.length) timeline.from(rest, { autoAlpha: 0, y: 10, duration: .5, stagger: .07 }, .55)
    const footer = screen.querySelectorAll('.access-footer > *')
    if (footer.length) timeline.from(footer, { autoAlpha: 0, y: 6, duration: .45, stagger: .04 }, .75)
  }, screen)
  releaseChoreography()
  return () => context.revert()
}

export interface AccessExit { ready: Promise<void>; undo: () => void }

/**
 * "Ignição" ao continuar com o Google: o botão afunda, o tecido solta uma onda de choque a partir
 * do cartão, o conteúdo do cartão sobe e se desfaz, a borda acende e o tecido se fecha numa íris em
 * volta do botão. `pronto` resolve quando dá para sair da página (nunca depois de ~1,4 s, mesmo com a
 * aba oculta); `desfazer` devolve a tela ao normal (voltar do Google pelo histórico).
 */
export function exitAccessScreen(button: HTMLElement | null): AccessExit {
  if (!button || !prepare()) return { ready: Promise.resolve(), undo: () => {} }
  const screen = button.closest<HTMLElement>('.access-screen')
  const box = button.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  window.dispatchEvent(new CustomEvent(SHOCKWAVE_EVENT, { detail: { x, y } }))

  let finish!: () => void
  const ready = new Promise<void>(resolve => { finish = resolve })
  const timer = window.setTimeout(() => finish(), 1400)
  const context = gsap.context(() => {
    const timeline = gsap.timeline({ defaults: { ease: BLOCK_EASE }, onComplete: () => finish() })
    timeline.to(button, { scale: .955, duration: .09, ease: 'power2.out' }, 0)
      .to(button, { scale: 1, duration: .7, ease: 'elastic.out(1, .4)' }, .09)
    if (!screen) return
    const card = screen.querySelector('.access-card')
    if (card) {
      timeline.to(card, { scale: 1.025, duration: .8, ease: TEXT_EASE }, .08)
      // O vidro se desfaz antes de a íris chegar ao cartão (~0,83 s): com vidro sobrando, o desfoque
      // mostrava o tecido já recortado e deixava um retângulo fantasma de bordas pontilhadas.
      timeline.to(card, { '--glass': 0, duration: .45, ease: 'power1.inOut' }, .3)
    }
    const content = screen.querySelectorAll('.access-card > .brand, .access-header > *')
    if (content.length) timeline.to(content, { autoAlpha: 0, y: -14, filter: 'blur(6px)', duration: .42, ease: 'power2.in', stagger: .05 }, .12)
    const others = Array.from(screen.querySelectorAll<HTMLElement>('.access-actions > *')).filter(item => item !== button && !item.contains(button))
    if (others.length) timeline.to(others, { autoAlpha: 0, duration: .3 }, .15)
    const border = screen.querySelector('.access-border')
    if (border) timeline.to(border, { filter: 'brightness(2.4) saturate(1.4)', duration: .25, ease: 'power2.out' }, .12).to(border, { autoAlpha: 0, duration: .35 }, .6)
    const footer = screen.querySelectorAll('.access-footer > *')
    if (footer.length) timeline.to(footer, { autoAlpha: 0, y: 6, duration: .3, stagger: .03 }, .3)
    // Íris: o tecido e o véu se fecham num círculo até o botão, que fica sozinho no escuro.
    const background = screen.querySelectorAll('.candle-fabric-host, .access-veil')
    if (background.length) {
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      timeline.fromTo(background,
        { clipPath: `circle(${radius.toFixed(0)}px at ${x.toFixed(0)}px ${y.toFixed(0)}px)` },
        { clipPath: `circle(0px at ${x.toFixed(0)}px ${y.toFixed(0)}px)`, duration: .55, ease: 'power3.in' }, .4)
    }
  }, screen ?? button)
  return {
    ready: ready.then(() => window.clearTimeout(timer)),
    undo: () => { window.clearTimeout(timer); context.revert() },
  }
}
