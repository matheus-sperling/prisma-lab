<script setup lang="ts">
// Landing pública: vitrine da pesquisa e porta do laboratório. Um canvas fixo com a cena do prisma
// fica atrás do texto; a rolagem leva a câmera pelas 7 paradas. Resultados só dentro do lab.
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin'
import Lenis, { type VirtualScrollData } from 'lenis'
import 'lenis/dist/lenis.css'
import { releaseChoreography } from '~/composables/choreography'
import { bindHoverScramble, scrambleTitle } from '~/composables/scramble-text'
import { PRISM_ALPHABET, getScrambleAlphabet } from '~/utils/scramble-alphabets'
import { STOP_COUNT, getPrismColor } from '~/utils/prism-scene/model'
import type { SceneMarks } from '~/utils/prism-scene/engine'
import { COMPLETE_STAGE_REVEAL, HIDDEN_RULE_REVEAL, HIDDEN_TEST_REVEAL, composeInitialStageReveal, type StageRevealPatch, type TestLiveMarketSnapshot } from '~/utils/prism-scene/stage-ascii'
import { LOADER_JOIN_SECONDS, LOADER_MIN_HOLD_MS, type LoaderChrome } from '~/utils/prism-loader'
import { composeSparklineGeometry } from '~/utils/sparkline'
import { getScrollFriction } from '~/utils/scroll-friction'
import { composeRayCardPlacement, getRayCardDimensions, getRayRange, getRayTrendTone } from '~/utils/ray-card'
import { PORTFOLIO, PORTFOLIO_SYMBOLS } from '#shared/data/portfolio'

definePageMeta({ layout: false })
useSeoMeta({
  title: LANDING_SEO.title,
  description: LANDING_SEO.description,
  ogTitle: LANDING_SEO.title,
  ogDescription: LANDING_SEO.description,
  ogType: 'website',
})

// Sem JavaScript a abertura nunca roda: o texto aparece de uma vez.
useHead({
  noscript: [{ innerHTML: '<style>.is-intro-pending :is(.landing-topbar,.landing-block,.landing-rail){visibility:visible!important}.prism-loader{display:none}</style>' }],
  // Roda antes do corpo da página: sem isto o navegador devolve a rolagem do meio ao recarregar e,
  // até o JavaScript da página assumir, o loading aparece por cima de uma seção do meio, com o texto
  // dela. Mesma regra de getLandingStart: recarregar ou chegar sem âncora começa do topo.
  // A trava no próprio history segura o 'manual' até a página montar: o roteador do Nuxt o devolve
  // para 'auto' ao iniciar, e o Chrome então restaura a rolagem do meio no fim do carregamento.
  script: [{ key: 'landing-scroll-top', tagPosition: 'head', innerHTML: "(function(){var n=performance.getEntriesByType('navigation')[0];if((n&&n.type==='reload')||!location.hash){history.scrollRestoration='manual';try{Object.defineProperty(history,'scrollRestoration',{configurable:true,get:function(){return'manual'},set:function(){}})}catch(e){}scrollTo(0,0)}})()" }],
})

const { loggedIn } = useUserSession()
// Só a primeira renderização do documento pode ser um recarregamento; chegar por navegação interna
// (ao sair do laboratório) nunca é, mesmo que o documento tenha sido recarregado antes em outra página.
const isDocumentStart = import.meta.client && useNuxtApp().isHydrating === true
const router = useRouter()
const [opening, ...middleStops] = LANDING_STOPS
// A última parada não é um bloco de texto: é a própria tela de login, que entra no fim do voo.
const door = middleStops.pop()!
const stops = middleStops
/** Um traço por moeda na parada do espectro, nas cores do prisma, da primeira à última. */
const SPECTRUM_TICK_COUNT = 40
const spectrumTicks = Array.from({ length: SPECTRUM_TICK_COUNT }, (_, index) => {
  const [red, green, blue] = getPrismColor(index / (SPECTRUM_TICK_COUNT - 1)).map(channel => Math.round(channel * 255))
  return `rgb(${red} ${green} ${blue})`
})

// Um fluxo só com as 40 moedas: a parada do mercado mostra o BTC e a do espectro, todas.
const { tickers, start: startTicker, stop: stopTicker } = useLiveTickers(PORTFOLIO_SYMBOLS)
const ticker = computed(() => tickers.value.get(LIVE_TICKER_SYMBOL) ?? null)
const tickerPair = `${LIVE_TICKER_SYMBOL.replace(/USDT$/, '')}/USDT`
const priceFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percentFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'never' })
const unitPriceFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })
const smallPriceFormat = new Intl.NumberFormat('pt-BR', { minimumSignificantDigits: 4, maximumSignificantDigits: 4 })
/** Preço com casas que fazem sentido para o tamanho dele: 2 a partir de 100, 4 a partir de 1, e 4 algarismos abaixo de 1. */
function formatCoinPrice(price: number) {
  if (price >= 100) return priceFormat.format(price)
  return price >= 1 ? unitPriceFormat.format(price) : smallPriceFormat.format(price)
}
const tickerPrice = ref<HTMLElement | null>(null)
// Função de ref: dentro do v-for das paradas um ref simples viraria lista.
function setTickerPrice(element: unknown) { tickerPrice.value = element instanceof HTMLElement ? element : null }
// A cada preço novo o número pisca na cor da direção e volta ao branco.
watch(() => ticker.value?.price, (price, previousPrice) => {
  if (!price || !previousPrice || price === previousPrice || isReduced.value) return
  tickerPrice.value?.animate([{ color: price > previousPrice ? 'var(--green)' : 'var(--red)' }, { color: 'var(--text)' }], { duration: 900, easing: 'ease-out' })
})

const authorshipRows = computed(() => [
  { label: 'Autor', value: AUTHORSHIP.author },
  { label: 'Orientador', value: AUTHORSHIP.advisor },
  { label: 'Curso', value: AUTHORSHIP.course },
  { label: 'Instituição', value: AUTHORSHIP.institution },
  { label: 'Ano', value: AUTHORSHIP.year },
])

const page = ref<HTMLElement | null>(null)
const progress = ref(0)
const activeStop = ref(0)
const isReduced = ref(false)
const isSceneReady = ref(false)
const hasFallback = ref(false)
/**
 * Loading da abertura: três prismas pequenos vêm no HTML e se animam enquanto o 3D carrega. Com a cena
 * pronta, os símbolos deles voam até formar o prisma grande (PrismLoader.vue), e o cromo da cena acende
 * em cada casa em que um pousa (assemble de 0 a 1).
 * Começa ligado para já sair do servidor.
 */
const isLoaderActive = ref(true)
const isLoaderAssembling = ref(false)
const assemble = ref(0)
const loader = useTemplateRef<{ join: (chrome?: LoaderChrome) => Promise<number>; setReveal: (time: number) => void }>('loader')
/**
 * Abertura: a cena acende com o próprio prisma em ASCII de frente, reto, no centro (intro 0). Depois
 * a câmera o leva até a pose da landing (intro 1), a luz acende e só então o texto entra (isIntroDone).
 */
const intro = ref(0)
const isIntroDone = ref(false)
/** A página só rola depois que o prisma chega à pose da landing (fim do voo da abertura). */
const isScrollLocked = ref(true)
/** Parada (0..6) em que a tela de login começa a tomar o lugar do prisma: depois da autoria sair de foco. */
const DOOR_REVEAL_START = STOP_COUNT - 1.8
/**
 * Parada em que o login já tomou a tela inteira: um pouco antes do último pixel. No celular a barra
 * do navegador encolhe e cresce e a rolagem pode parar algumas dezenas de pixels antes do fim; sem
 * essa folga, o prisma e a barra do topo voltavam a aparecer no alto do login.
 */
const DOOR_REVEAL_END = STOP_COUNT - 1.15
/** 0..1: quanto a tela de login já tomou o lugar do prisma (do fim da autoria até a porta). */
const doorReveal = computed(() => Math.min(1, Math.max(0, progress.value * (STOP_COUNT - 1) - DOOR_REVEAL_START) / (DOOR_REVEAL_END - DOOR_REVEAL_START)))
// A tela de login monta logo ao abrir, ainda no preto antes de a cena acender: o shader do tecido de
// candles leva ~0,7 s para compilar no Firefox (sem compilação paralela) e, montado na rolagem, travava
// a página ao chegar na autoria. O tecido só anima perto do fim, para não rodar dois WebGL a página toda.
const hasDoor = ref(false)
const isDoorNear = computed(() => activeStop.value >= STOP_COUNT - 2 || doorReveal.value > 0)
let context: gsap.Context | undefined
/** Tween que liga a rolagem ao progresso da câmera; o pulo até a porta o termina na hora. */
let progressTween: gsap.core.Tween | undefined
let reducedQuery: MediaQueryList | undefined
let lenis: Lenis | undefined

/** Voo entre âncoras: acelera e freia como a câmera, com duração pela distância. */
const MIN_FLIGHT_SECONDS = .8
const MAX_FLIGHT_SECONDS = 2.2
const easeInOutExpo = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2

function handleTick(time: number) {
  lenis?.raf(time * 1000)
}

/** Posições (px) em que cada parada do meio está no ponto ideal: topo da seção no topo da tela. */
let frictionAnchors: number[] = []
function updateFrictionAnchors() {
  frictionAnchors = gsap.utils.toArray<HTMLElement>('.landing-stop:not(.landing-hero, .landing-door)', page.value)
    .map(section => section.getBoundingClientRect().top + window.scrollY)
}

/**
 * Freia a roda perto do ponto ideal das paradas. Pelo gancho do Lenis: o `wheelMultiplier` é copiado
 * na criação e mudá-lo depois não tem efeito. O toque segue nativo (sem `syncTouch`).
 */
function handleVirtualScroll(data: VirtualScrollData) {
  if (lenis && data.event.type === 'wheel') {
    const friction = getScrollFriction(lenis.scroll, frictionAnchors, innerHeight)
    data.deltaX *= friction
    data.deltaY *= friction
  }
  return true
}

/** Rolagem suave na landing (Lenis), ligada ao relógio do GSAP. "Reduzir movimento" fica sem ela. */
function setupSmoothScroll() {
  stopSmoothScroll()
  if (isReduced.value) return
  lenis = new Lenis({ lerp: .1, anchors: false, virtualScroll: handleVirtualScroll })
  lenis.on('scroll', ScrollTrigger.update)
  if (isScrollLocked.value) lenis.stop()
  gsap.ticker.add(handleTick)
  gsap.ticker.lagSmoothing(0)
}

/** Trava a rolagem da página (roda, toque, teclado e barra); os pulos programáticos seguem funcionando. */
function lockScroll() {
  isScrollLocked.value = true
  document.documentElement.style.overflow = 'hidden'
  lenis?.stop()
}

function unlockScroll() {
  if (!isScrollLocked.value) return
  isScrollLocked.value = false
  document.documentElement.style.removeProperty('overflow')
  lenis?.start()
}

function stopSmoothScroll() {
  if (!lenis) return
  gsap.ticker.remove(handleTick)
  gsap.ticker.lagSmoothing(500, 33)
  lenis.destroy()
  lenis = undefined
}

function handleReducedChange() {
  isReduced.value = !!reducedQuery?.matches
  setupSmoothScroll()
  setupScroll()
  setupHoverScrambles()
}

const waitFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

/**
 * Leva a uma parada sem pulo seco. Com movimento, a página voa até lá (a câmera atravessa as
 * paradas no caminho); com "reduzir movimento", e sempre para a porta, a tela esmaece, troca e volta. Para a porta, o login
 * é montado e pintado antes de sair, e o foco vai para ele ao pousar.
 */
async function flyTo(id: string) {
  const root = page.value
  const isDoor = id === door.id
  if (isDoor) {
    hasDoor.value = true
    await nextTick()
    await waitFrame()
    await waitFrame()
    // Remede sempre antes do pulo: o login pode ter acabado de entrar e, no celular, a barra do
    // navegador muda a altura da tela sem o Lenis saber. Com medidas velhas o pulo para antes do fim.
    lenis?.resize()
    ScrollTrigger.refresh()
  }
  const target = document.getElementById(id)
  if (!root || !target) return
  // Pedir uma parada (como "Pular introdução") no meio da abertura também libera a rolagem.
  unlockScroll()
  history.replaceState(history.state, '', `#${id}`)
  const focusDoor = () => {
    if (isDoor) target.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus({ preventScroll: true })
  }
  // A porta não voa: atravessar as 7 paradas até o login demora e engasga. A tela esmaece, pula
  // direto para o fim (com a câmera já lá, sem o scrub correr as cenas por trás) e acende.
  if (!lenis || isDoor) {
    await gsap.to(root, { autoAlpha: 0, duration: .25, ease: 'power1.in' })
    // A porta é o fim da página: vai até o último pixel, não só até o topo da seção. Pela altura
    // real da página, e não pelo limite guardado no Lenis; depois o Lenis só copia onde parou.
    if (isDoor) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      lenis?.scrollTo(window.scrollY, { immediate: true, force: true })
    }
    else if (lenis) lenis.scrollTo(target, { immediate: true, force: true })
    else target.scrollIntoView({ behavior: 'instant' })
    ScrollTrigger.update()
    if (isDoor) {
      progressTween?.scrollTrigger?.getTween()?.progress(1)
      progress.value = 1
    }
    await waitFrame()
    await gsap.to(root, { autoAlpha: 1, duration: .35, ease: 'power1.out', clearProps: 'opacity,visibility' })
    focusDoor()
    return
  }
  const distance = Math.abs(target.getBoundingClientRect().top) / innerHeight
  const duration = Math.min(MAX_FLIGHT_SECONDS, Math.max(MIN_FLIGHT_SECONDS, .6 + distance * .35))
  lenis.scrollTo(target, { duration, easing: easeInOutExpo, force: true, onComplete: focusDoor })
}

/** Links internos da landing (#porta, #luz, trilho) voam em vez de pular, antes do roteador agir. */
function handleAnchorClick(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"], a[href^="/#"]')
  const id = link?.getAttribute('href')?.split('#')[1]
  if (!id || !document.getElementById(id) && id !== door.id) return
  event.preventDefault()
  flyTo(id)
}

/**
 * Liga a rolagem à cena. Normal: a câmera acompanha a rolagem com um leve atraso (scrub).
 * "Reduzir movimento" (só nesta cena; o resto do app segue a decisão do projeto): sem voo, a cena
 * pula para a parada visível e o canvas troca com um esmaecer curto.
 */
function setupScroll() {
  context?.revert()
  for (const split of readingSplits) split.revert()
  readingSplits = []
  detailTimelines.clear()
  const root = page.value
  if (!root) return
  updateFrictionAnchors()
  context = gsap.context(() => {
    const track = root.querySelector('.landing-stops')
    const sections = gsap.utils.toArray<HTMLElement>('.landing-stop', root)
    const isSectionPassed = (id: string) => {
      const target = sections.find(section => section.id === id)
      return !!target && target.getBoundingClientRect().bottom < innerHeight * .45
    }
    sceneCanvas.value?.setStageReveal(composeInitialStageReveal({
      isReduced: isReduced.value,
      isRulePassed: isSectionPassed('prisma'),
      isTestPassed: isSectionPassed('teste'),
    }))
    if (!isReduced.value) {
      for (const section of sections) setupStopMotion(section)
    }
    sections.forEach((section, index) => {
      ScrollTrigger.create({
        trigger: section,
        start: 'top 55%',
        end: 'bottom 45%',
        onToggle: (self) => { if (self.isActive) activeStop.value = index },
        // Cada parada decodifica o título com o ruído da sua cena; a abertura e a porta não têm h2.
        onEnter: () => playStopEntrance(section),
        onEnterBack: () => playStopEntrance(section),
      })
    })
    if (isReduced.value) {
      sceneCanvas.value?.setStageReveal(COMPLETE_STAGE_REVEAL)
      return
    }
    const state = { progress: progress.value }
    progressTween = gsap.to(state, {
      progress: 1,
      ease: 'none',
      // Com a rolagem suave o Lenis já amacia: o scrub curto evita somar dois atrasos.
      scrollTrigger: { trigger: track, start: 'top top', end: 'bottom bottom', scrub: lenis ? .4 : .9 },
      onUpdate: () => { progress.value = state.progress },
    })
  }, root)
}

function playStopEntrance(section: HTMLElement) {
  if (isReduced.value) return
  const title = section.querySelector<HTMLElement>('.landing-title')
  if (title) scrambleTitle(title, getScrambleAlphabet(section.id))
  detailTimelines.get(section)?.restart(true)
}

let readingSplits: SplitText[] = []
/** Entrada do detalhe de cada parada (cotação, regra, espectro, passos, autoria), tocada ao chegar nela. */
const detailTimelines = new Map<HTMLElement, gsap.core.Timeline>()

/**
 * Movimento de uma parada do meio, sem cartão: o bloco sobe do fundo desfocado e sai por cima
 * (ligado à rolagem), o parágrafo acende palavra por palavra conforme se lê e o detalhe entra.
 * O parágrafo recebe uma variável só (--read); cada palavra calcula a própria opacidade no CSS.
 */
function setupStopMotion(section: HTMLElement) {
  if (section.matches('.landing-hero, .landing-door')) return
  const block = section.querySelector<HTMLElement>('.landing-block')
  if (block) {
    const travel = gsap.timeline({ scrollTrigger: { trigger: section, start: 'top bottom', end: 'bottom top', scrub: true } })
    travel.fromTo(block, { opacity: 0, y: 56, filter: 'blur(8px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', ease: 'power2.out', duration: .32 }, .08)
    // A autoria não sai: fica na tela enquanto o login acende por trás dela.
    if (section.id === 'autoria') travel.set({}, {}, 1)
    else travel.to(block, { opacity: 0, y: -56, filter: 'blur(6px)', ease: 'power2.in', duration: .3 }, .62)
  }
  const text = section.querySelector<HTMLElement>('[data-read]')
  if (text) {
    const split = SplitText.create(text, { type: 'words', wordsClass: 'landing-word' })
    readingSplits.push(split)
    split.words.forEach((word, index) => (word as HTMLElement).style.setProperty('--i', String(index)))
    text.style.setProperty('--word-count', String(split.words.length))
    gsap.fromTo(text, { '--read': 0 }, { '--read': 1, ease: 'none', scrollTrigger: { trigger: text, start: 'top 90%', end: () => narrowQuery?.matches ? 'bottom 94%' : 'bottom 76%', scrub: true } })
  }
  const detail = composeDetailTimeline(section)
  if (!detail) return
  detailTimelines.set(section, detail)
  // Parada que já ficou para trás (chegou por âncora mais abaixo): o detalhe já aparece pronto.
  if (section.getBoundingClientRect().bottom < innerHeight * .45) detail.progress(1)
}

function composeDetailTimeline(section: HTMLElement): gsap.core.Timeline | undefined {
  const timeline = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } })
  const query = (selector: string) => gsap.utils.toArray<HTMLElement>(selector, section)
  switch (section.id) {
    case 'luz':
      timeline.from(query('[data-detail]'), { opacity: 0, y: 10, duration: .7 }, .35)
      break
    case 'prisma': {
      const tokens = query('[data-rule-token]')
      timeline.from(query('[data-detail]'), { opacity: 0, duration: .4 }, .3)
      tokens.forEach((token, index) => {
        const at = .4 + index * .22
        timeline.from(token, { opacity: 0, y: 8, duration: .6 }, at)
        timeline.to(token, { duration: .55, ease: 'none', scrambleText: { text: token.textContent ?? '', chars: PRISM_ALPHABET.chars, speed: .6 } }, at)
        // O traço de cada regra se estende logo antes do sinal (compra ou venda) que ele liga.
        const link = token.previousElementSibling
        if (link?.matches('[data-rule-link]')) timeline.from(link, { scaleX: 0, transformOrigin: 'left center', duration: .5, ease: 'power2.inOut' }, at - .13)
      })
      // Gravação ASCII dentro do prisma sincronizada com os chips da regra; depois o gráfico toca em
      // loop, acendendo a venda e a compra e piscando a face do prisma em vermelho e verde.
      const ruleState = { ...HIDDEN_RULE_REVEAL }
      const pushRuleReveal = () => sceneCanvas.value?.setStageReveal(ruleState)
      // Zera imediatamente no t = 0 ao entrar/reentrar na parada, evitando flash antes do início da curva.
      timeline.eventCallback('onStart', () => {
        Object.assign(ruleState, HIDDEN_RULE_REVEAL)
        pushRuleReveal()
      })
      timeline.fromTo(ruleState, { ...HIDDEN_RULE_REVEAL }, { ruleChart: 1, duration: 1.05, ease: 'power2.inOut', immediateRender: false, onUpdate: pushRuleReveal }, .05)
      timeline.to(ruleState, { ruleRsi: 1, duration: .5, onUpdate: pushRuleReveal }, .45)
      timeline.to(ruleState, { ruleEma: 1, duration: .5, onUpdate: pushRuleReveal }, .89)
      timeline.to(ruleState, { ruleSignal: 1, duration: .55, onUpdate: pushRuleReveal }, 1.1)
      timeline.set(ruleState, { rulePlayback: 1, onComplete: pushRuleReveal }, 1.7)
      break
    }
    case 'espectro': {
      const counter = section.querySelector<HTMLElement>('[data-count]')
      const target = Number(counter?.dataset.count ?? 0)
      const state = { value: 0 }
      timeline.from(query('[data-detail]'), { opacity: 0, y: 10, duration: .6 }, .3)
      timeline.to(state, { value: target, duration: 1.3, ease: 'power3.out', onUpdate: () => { if (counter) counter.textContent = String(Math.round(state.value)) } }, .35)
      timeline.from(query('[data-spectrum-tick]'), { scaleY: 0, transformOrigin: 'bottom center', duration: .8, stagger: .018 }, .35)
      break
    }
    case 'teste': {
      const [first, second] = query('[data-step]')
      timeline.from(first!, { opacity: 0, x: -10, duration: .6 }, .35)
      timeline.from(query('[data-step-link]'), { scaleX: 0, transformOrigin: 'left center', duration: .7, ease: 'power2.inOut' }, .55)
      // O passo "Experimento na conta Demo" entra junto da abertura óptica da lente em AGORA (0,25 + 1,75 = 2,0 s).
      timeline.from(second!, { opacity: 0, x: -10, duration: .6 }, 1.95)
      const testState = { ...HIDDEN_TEST_REVEAL }
      const pushTestReveal = () => sceneCanvas.value?.setStageReveal(testState)
      // Zera imediatamente no t = 0 ao entrar/reentrar na parada, mantendo a lente fechada até o scanner iniciar.
      timeline.eventCallback('onStart', () => {
        Object.assign(testState, HIDDEN_TEST_REVEAL)
        pushTestReveal()
      })
      timeline.fromTo(testState, { testHistory: 0 }, { testHistory: 1, duration: .4, ease: 'power2.out', immediateRender: false, onUpdate: pushTestReveal }, .25)
      timeline.to(testState, { testNow: 1, duration: .35, onUpdate: pushTestReveal }, .25)
      timeline.set(testState, { testPlayback: 1, onComplete: pushTestReveal }, .25)
      timeline.set(testState, { testDemo: 1, onComplete: pushTestReveal }, 1.95)
      break
    }
    case 'autoria':
      timeline.from(query('.landing-authorship > div'), { clipPath: 'inset(0 100% 0 0)', duration: .9, stagger: .09, ease: 'power3.inOut', clearProps: 'clipPath' }, .3)
      break
    default:
      return undefined
  }
  return timeline
}

/**
 * Mercado no leque (parada do espectro): cada raio é uma moeda e brilha conforme a variação de 24 h
 * dela, com as etiquetas das maiores altas e quedas integradas à luz dentro do WebGL. A página só
 * posiciona por cima o cartão do raio sob o cursor (elemento fixo no DOM, movido direto por estilo,
 * sem reatividade do Vue por quadro).
 */
const rayCoins = PORTFOLIO.map((coin, index) => {
  const [red, green, blue] = getPrismColor(index / (PORTFOLIO.length - 1)).map(channel => Math.round(channel * 255))
  return {
    symbol: coin.symbol,
    asset: coin.asset,
    name: coin.name,
    rank: coin.rank,
    rayColorRgb: `${red} ${green} ${blue}`,
  }
})
const rayChanges = computed(() => rayCoins.map(({ symbol }) => tickers.value.get(symbol)?.changePercent ?? null))
const SPARKLINE_WIDTH = 196
const SPARKLINE_HEIGHT = 38
let narrowQuery: MediaQueryList | undefined
const isNarrow = ref(false)
function handleNarrowChange() { isNarrow.value = !!narrowQuery?.matches }
const marksLayer = ref<HTMLElement | null>(null)
const hoverCard = ref<HTMLElement | null>(null)
let lastMarksOpacity = ''
/** Moeda do cartão sob o cursor: só muda quando o cursor troca de raio. */
const hoveredIndex = ref(-1)
/** Mantém o último raio exibido durante o esmaecer de saída para o cartão não encolher vazio. */
const lastHoveredIndex = ref(-1)
watch(hoveredIndex, (index) => { if (index >= 0) lastHoveredIndex.value = index })
const isHoverCardShown = computed(() => hoveredIndex.value >= 0)
// Vidro líquido do cartão (a borda refrata o canvas como uma lente): só o Chromium aplica filtro
// SVG no backdrop-filter; nos outros navegadores o cartão fica com o vidro desfocado comum.
const RAY_CARD_GLASS_ID = 'ray-card-glass'
const rayCardGlass = ref<{ width: number; height: number; radius: number } | null>(null)
let rayCardResizeObserver: ResizeObserver | undefined
let glassCard: HTMLElement | null = null
// O cartão só existe depois que a cena monta (e some no modo sem WebGL): acompanha o elemento.
function setupRayCardGlass(card: HTMLElement | null) {
  if (card === glassCard) return
  glassCard = card
  rayCardResizeObserver?.disconnect()
  rayCardResizeObserver = undefined
  rayCardGlass.value = null
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands
  if (!card || !brands?.some(({ brand }) => brand === 'Chromium')) return
  const radius = Number.parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0
  rayCardResizeObserver = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize[0]
    if (!box) return
    const width = Math.round(box.inlineSize)
    const height = Math.round(box.blockSize)
    const current = rayCardGlass.value
    if (width > 0 && height > 0 && (width !== current?.width || height !== current.height)) rayCardGlass.value = { width, height, radius }
  })
  rayCardResizeObserver.observe(card)
}
watch(hoverCard, setupRayCardGlass, { flush: 'post' })
// Candles das últimas 24 h de cada moeda: correm pelos raios e desenham o gráfico do cartão.
const { candles, loadCandles } = useHourlyCandles()
const rayCandles = computed(() => rayCoins.map(({ symbol }) => candles.value.get(symbol) ?? null))
const hoveredCoin = computed(() => {
  const coin = rayCoins[lastHoveredIndex.value]
  if (!coin) return null
  const ticker = tickers.value.get(coin.symbol)
  const closes = candles.value.get(coin.symbol)?.map(candle => candle.close)
  const trendTone = getRayTrendTone(ticker)
  const formattedPrice = ticker ? formatCoinPrice(ticker.price) : null
  return {
    ...coin,
    ticker,
    trendTone,
    formattedPrice,
    isPriceCompact: formattedPrice !== null && formattedPrice.length > 9,
    sparkline: closes ? composeSparklineGeometry(closes, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, 4) : null,
    range: getRayRange(ticker, closes),
  }
})
// Os candles vêm ao chegar perto do espectro (e de novo quando envelhecem, ao voltar a ele).
const isSpectrumNear = computed(() => activeStop.value >= 2 && activeStop.value <= 4)
watch(isSpectrumNear, (isNear) => { if (isNear) void loadCandles(PORTFOLIO_SYMBOLS) }, { immediate: true })

const sceneCanvas = ref<{ flashRays: () => void; setStageReveal: (patch: StageRevealPatch) => void; setTestMarket: (snapshot: TestLiveMarketSnapshot) => void } | null>(null)

function handleSceneMarks(marks: SceneMarks) {
  const layer = marksLayer.value
  if (!layer) return
  const hover = marks.opacity > 0 ? marks.hover : null
  if ((hover?.index ?? -1) !== hoveredIndex.value) hoveredIndex.value = hover?.index ?? -1
  const card = hoverCard.value
  // Lê layout antes de escrever estilos para evitar reflow síncrono a cada quadro do WebGL.
  let placement: ReturnType<typeof composeRayCardPlacement> | null = null
  if (hover && card) {
    const dimensions = getRayCardDimensions(card.offsetWidth, card.offsetHeight, card.childElementCount > 0)
    placement = composeRayCardPlacement({
      cursorX: hover.x,
      cursorY: hover.y,
      cardWidth: dimensions.width,
      cardHeight: dimensions.height,
      layerWidth: layer.clientWidth,
      layerHeight: layer.clientHeight,
    })
  }
  const formattedOpacity = marks.opacity.toFixed(3)
  if (formattedOpacity !== lastMarksOpacity) {
    lastMarksOpacity = formattedOpacity
    layer.style.setProperty('--marks-opacity', formattedOpacity)
  }
  if (placement && card) {
    card.classList.toggle('is-flipped', placement.isFlipped)
    card.style.transform = `translate(${placement.x.toFixed(1)}px, ${placement.y.toFixed(1)}px)`
  }
}

/** Botões da landing embaralham o rótulo com os glifos do prisma quando o cursor entra. */
let unbindHoverScrambles: (() => void)[] = []
function setupHoverScrambles() {
  for (const unbind of unbindHoverScrambles) unbind()
  unbindHoverScrambles = []
  if (isReduced.value || !page.value) return
  unbindHoverScrambles = Array.from(page.value.querySelectorAll<HTMLElement>('[data-scramble-hover]'), button => bindHoverScramble(button, PRISM_ALPHABET))
}

watch(activeStop, (stop) => {
  if (isReduced.value) progress.value = stop / (STOP_COUNT - 1)
})

// As cotações só ficam ligadas da parada do mercado até a do espectro.
const isTickerNear = computed(() => activeStop.value <= 3)
watch(isTickerNear, (isNear) => { if (isNear) startTicker(); else stopTicker() })

// Feed de 1 min + negócios reais do BTC/USDT para a Lente do Presente (#teste), desligado em movimento reduzido e no celular.
const { snapshot: testMarketSnapshot, start: startTestMarket, stop: stopTestMarket } = useLiveTestMarket()
const isTestFeedNear = computed(() => activeStop.value >= 3 && activeStop.value <= 5 && !isReduced.value && !isNarrow.value)
watch(isTestFeedNear, (isNear) => { if (isNear) startTestMarket(); else stopTestMarket() })
watch(testMarketSnapshot, (snapshot) => { sceneCanvas.value?.setTestMarket(snapshot) })

/** Entrada da abertura: o letreiro acende em pontos, o texto sobe palavra por palavra, os botões depois. */
function enterOpening(root: HTMLElement) {
  return gsap.context(() => {
    const timeline = gsap.timeline({ defaults: { ease: 'expo.out', clearProps: 'opacity,visibility,transform,filter' } })
    timeline.from('.landing-topbar', { autoAlpha: 0, y: -10, duration: .6 }, .1)
    timeline.from('.landing-wordmark', { autoAlpha: 0, filter: 'blur(10px)', scale: 1.04, duration: 1.1 }, .15)
    const lead = root.querySelector('.landing-lead')
    if (lead) {
      const split = SplitText.create(lead, { type: 'words', mask: 'words' })
      timeline.from(split.words, { yPercent: 115, duration: .62, stagger: .03, onComplete: () => split.revert() }, .45)
    }
    timeline.from('.landing-hero .landing-text, .landing-hero .landing-actions > *', { autoAlpha: 0, y: 10, duration: .5, stagger: .07 }, .7)
    timeline.from('.landing-rail', { autoAlpha: 0, duration: .6 }, 1)
  }, root)
}

/** Quanto o prisma fica parado no centro depois de acender (o canvas leva ~1,1 s para aparecer). */
const INTRO_HOLD_MS = 1200
const INTRO_SECONDS = 1.8
/**
 * Saindo do loading o prisma já está à vista e acabou de se preencher: segue quase na hora e chega
 * ao lugar dele mais depressa, sem a arrancada lenta.
 */
const INTRO_AFTER_LOADER_HOLD_MS = 120
const INTRO_AFTER_LOADER_SECONDS = 1.1
/** Sem a cena até aqui (rede travada), o texto entra assim mesmo; a cena acende depois, já na pose da landing. */
const INTRO_TIMEOUT_MS = 10000
let introTween: gsap.core.Tween | undefined
let introTimer: ReturnType<typeof setTimeout> | undefined
let isIntroStarted = false
/** Com o JavaScript rodando, quem cuida da abertura é ele: desliga a saída em CSS (landing-rescue). */
const isMounted = ref(false)

/** O texto da abertura entra (e a abertura acaba). */
function finishIntro() {
  if (isIntroDone.value) return
  isIntroDone.value = true
  const root = page.value
  if (root) openingContext = enterOpening(root)
}

/** Pula a abertura: a cena vai direto para a pose da landing e o texto entra. */
function skipIntro() {
  isIntroStarted = true
  stopLoader()
  clearTimeout(introTimer)
  intro.value = 1
  finishIntro()
  unlockScroll()
}

/**
 * Com a cena acesa e o prisma parado no centro, a câmera o leva até a pose da landing. Perto do fim
 * o texto entra. Com "reduzir movimento" não há voo: a cena já abre na pose da landing.
 */
async function playIntro(isAfterLoader = false) {
  if (isIntroStarted) return
  if (isReduced.value) return skipIntro()
  isIntroStarted = true
  clearTimeout(introTimer)
  await new Promise(resolve => setTimeout(resolve, isAfterLoader ? INTRO_AFTER_LOADER_HOLD_MS : INTRO_HOLD_MS))
  const state = { intro: intro.value }
  introTween = gsap.to(state, {
    intro: 1,
    duration: isAfterLoader ? INTRO_AFTER_LOADER_SECONDS : INTRO_SECONDS,
    ease: isAfterLoader ? 'power2.inOut' : 'power3.inOut',
    onUpdate: () => {
      intro.value = state.intro
      if (state.intro > .7) finishIntro()
    },
    // O texto entra antes, mas a rolagem só solta com o prisma já parado no lugar dele.
    onComplete: () => {
      finishIntro()
      unlockScroll()
    },
  })
}

function handleSceneReady(chrome?: LoaderChrome) {
  isSceneReady.value = true
  // Com o loading na tela, a abertura espera os símbolos formarem o prisma (assembleFromLoader).
  if (isLoaderActive.value) void assembleFromLoader(chrome)
  else void playIntro()
}

let assembleFrame = 0

/** Desde quando os três prismas se mexem na tela. */
let loaderStartTime = 0
/** Abrir a cena e o login prende a página: os dois esperam o loading desenhar o primeiro quadro. */
const isHeavyHeld = ref(true)
/** Sem notícia do loading até aqui, a página segue assim mesmo. */
const HEAVY_HOLD_LIMIT_MS = 800
let heavyTimer: ReturnType<typeof setTimeout> | undefined

function releaseHeavy() {
  clearTimeout(heavyTimer)
  if (!isHeavyHeld.value) return
  loaderStartTime = performance.now()
  isHeavyHeld.value = false
  // Monta o login já agora (ver hasDoor) e recalcula os gatilhos com a altura final da página.
  if (hasDoor.value) return
  hasDoor.value = true
  void nextTick(() => {
    lenis?.resize()
    ScrollTrigger.refresh()
  })
}

/** Maior avanço de assemble por quadro, em segundos: um quadro atrasado não pula a chegada do cromo. */
const MAX_ASSEMBLE_STEP = 1 / 15

/**
 * Depois de pelo menos LOADER_MIN_HOLD_MS à vista, os símbolos dos três partem para o prisma grande, e o
 * cromo da cena acende onde eles pousam. Com o prisma formado, a abertura segue.
 */
async function assembleFromLoader(chrome?: LoaderChrome) {
  const waitMs = LOADER_MIN_HOLD_MS - (performance.now() - loaderStartTime)
  if (waitMs > 0) await new Promise(resolve => setTimeout(resolve, waitMs))
  if (!isLoaderActive.value || !loader.value) return
  const startTime = await loader.value.join(chrome)
  // Abertura pulada ou página trocada nesse meio-tempo.
  if (!isLoaderActive.value) return
  isLoaderAssembling.value = true
  let elapsed = 0
  const step = (time: number) => {
    elapsed = Math.max(elapsed, Math.min((time - startTime) / 1000, elapsed + MAX_ASSEMBLE_STEP))
    loader.value?.setReveal(elapsed)
    assemble.value = Math.min(elapsed / LOADER_JOIN_SECONDS, 1)
    if (assemble.value < 1) {
      assembleFrame = requestAnimationFrame(step)
      return
    }
    assembleFrame = 0
    stopLoader()
    void playIntro(true)
  }
  assembleFrame = requestAnimationFrame(step)
}

function stopLoader() {
  if (isHeavyHeld.value && isMounted.value) releaseHeavy()
  cancelAnimationFrame(assembleFrame)
  assemble.value = 1
  isLoaderActive.value = false
  isLoaderAssembling.value = false
}

function handleSceneFallback() {
  stopLoader()
  hasFallback.value = true
  isSceneReady.value = false
  if (!isIntroStarted) skipIntro()
}

let openingContext: gsap.Context | undefined
let previousScrollRestoration: ScrollRestoration | undefined
onMounted(() => {
  gsap.registerPlugin(ScrollTrigger, SplitText, ScrambleTextPlugin)
  if (isTickerNear.value) startTicker()
  narrowQuery = matchMedia('(max-width: 720px)')
  isNarrow.value = narrowQuery.matches
  narrowQuery.addEventListener('change', handleNarrowChange)
  // Recarregar começa o voo do início, mesmo parado na porta: sem isso o navegador devolve a rolagem
  // do meio, a cena abre no meio e o login do fim aparece sem a entrada. Quem chega por âncora
  // (#porta ao sair do laboratório) vai direto a ela.
  // Solta a trava do script do head (o valor por baixo já é 'manual') e grava o 'manual' pelo
  // ScrollTrigger: ele guarda o valor que via ao ser registrado e o reaplica a cada refresh, então
  // escrever direto no history seria desfeito no primeiro recálculo.
  if (Object.hasOwn(history, 'scrollRestoration')) Reflect.deleteProperty(history, 'scrollRestoration')
  previousScrollRestoration = history.scrollRestoration
  ScrollTrigger.clearScrollMemory('manual')
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const start = getLandingStart({ hash: location.hash, doorId: door.id, isReload: isDocumentStart && navigation?.type === 'reload' })
  if (start === 'top') {
    // Pelo roteador, não pelo history: senão o vue-router devolve a âncora no próximo popstate.
    if (location.hash) void router.replace({ hash: '' })
    window.scrollTo(0, 0)
  }
  const root = page.value
  // O JavaScript chegou tão tarde que a saída em CSS já mostrou o texto: não o esconde de novo.
  const heroBlock = root?.querySelector('.landing-hero .landing-block')
  const isRescued = !!heroBlock && getComputedStyle(heroBlock).visibility === 'visible'
  isMounted.value = true
  lockScroll()
  releaseChoreography()
  reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')
  isReduced.value = reducedQuery.matches
  reducedQuery.addEventListener('change', handleReducedChange)
  if (isTestFeedNear.value) startTestMarket()
  root?.addEventListener('click', handleAnchorClick, { capture: true })
  // Fontes, o login montado e o redimensionar mudam a altura das paradas: remede o freio junto.
  ScrollTrigger.addEventListener('refresh', updateFrictionAnchors)
  setupSmoothScroll()
  setupScroll()
  setupHoverScrambles()
  // Chegou pedindo o login do fim (ao sair do laboratório ou por link com #porta): pula direto.
  if (start === 'door') {
    // Sem mostrar a abertura antes: a página já começa apagada e acende no login.
    if (root) gsap.set(root, { autoAlpha: 0 })
    skipIntro()
    void flyTo(door.id)
  }
  else if (isRescued) {
    skipIntro()
  }
  else {
    if (isReduced.value) stopLoader()
    introTimer = setTimeout(skipIntro, INTRO_TIMEOUT_MS)
  }
  if (isLoaderActive.value) heavyTimer = setTimeout(releaseHeavy, HEAVY_HOLD_LIMIT_MS)
  else releaseHeavy()
  // Fontes e imagens mudam a altura das seções: recalcula os gatilhos quando terminarem.
  document.fonts?.ready.then(() => ScrollTrigger.refresh())
  if (import.meta.dev) {
    const missing = getMissingAuthorship(AUTHORSHIP)
    if (missing.length) console.warn(`[landing] Autoria ainda provisória: ${missing.join(', ')} (app/utils/landing-content.ts)`)
  }
})

onBeforeUnmount(() => {
  if (previousScrollRestoration) ScrollTrigger.clearScrollMemory(previousScrollRestoration)
  unlockScroll()
  ScrollTrigger.removeEventListener('refresh', updateFrictionAnchors)
  reducedQuery?.removeEventListener('change', handleReducedChange)
  narrowQuery?.removeEventListener('change', handleNarrowChange)
  stopTestMarket()
  for (const split of readingSplits) split.revert()
  page.value?.removeEventListener('click', handleAnchorClick, { capture: true })
  stopSmoothScroll()
  for (const unbind of unbindHoverScrambles) unbind()
  setupRayCardGlass(null)
  clearTimeout(introTimer)
  clearTimeout(heavyTimer)
  introTween?.kill()
  cancelAnimationFrame(assembleFrame)
  openingContext?.revert()
  context?.revert()
})
</script>

<template>
  <div ref="page" class="landing" :class="{ 'is-mounted': isMounted, 'is-scene-ready': isSceneReady, 'is-intro-pending': !isIntroDone, 'is-reduced': isReduced, 'is-loader-active': isLoaderActive, 'is-loader-pending': isLoaderActive && !isLoaderAssembling, 'is-loader-assembling': isLoaderAssembling }">
    <a class="landing-skip" href="#porta">Pular para a entrada do laboratório</a>

    <div class="landing-stage" aria-hidden="true" :style="{ opacity: 1 - doorReveal }">
      <PrismFallback v-if="hasFallback" class="landing-fallback" :is-figure-visible="isIntroDone" />
      <PrismSceneCanvas v-else ref="sceneCanvas" :progress="progress" :intro="intro" :assemble="assemble" :is-reduced="isReduced" :is-paused="doorReveal >= 1" :is-held="isHeavyHeld" :ray-changes="rayChanges" :ray-candles="rayCandles" :on-marks="handleSceneMarks" @ready="handleSceneReady" @fallback="handleSceneFallback" />
      <div class="landing-veil" />
      <PrismLoader v-if="isLoaderActive" ref="loader" @started="releaseHeavy" />
      <div v-if="!hasFallback" ref="marksLayer" class="landing-marks">
        <!-- Cartão de vidro do raio sob o cursor (as etiquetas das maiores altas e quedas vivem dentro do canvas WebGL). -->
        <LiquidGlassFilter v-if="rayCardGlass" :id="RAY_CARD_GLASS_ID" v-bind="rayCardGlass" />
        <article
          ref="hoverCard"
          class="landing-ray-card"
          :class="{ 'is-shown': isHoverCardShown && !!hoveredCoin, 'is-liquid': !!rayCardGlass }"
          :style="hoveredCoin ? { '--ray-rgb': hoveredCoin.rayColorRgb } : undefined">
          <template v-if="hoveredCoin">
            <header class="landing-ray-card-header">
              <div class="landing-ray-card-identity">
                <CoinAvatar :key="hoveredCoin.asset" :asset="hoveredCoin.asset" small />
                <span class="landing-ray-card-pair"><strong>{{ hoveredCoin.asset }}</strong><span>/USDT</span></span>
              </div>
              <span class="landing-ray-card-rank">#{{ hoveredCoin.rank }}</span>
            </header>

            <div class="landing-ray-card-metrics">
              <div class="landing-ray-card-primary">
                <span class="landing-ray-card-price" :class="{ 'is-compact': hoveredCoin.isPriceCompact }">{{ hoveredCoin.formattedPrice ?? 'Conectando…' }}</span>
                <span class="landing-ray-card-name">{{ hoveredCoin.name }}</span>
              </div>
              <div v-if="hoveredCoin.ticker" class="landing-ray-card-delta" :class="hoveredCoin.trendTone === 'down' ? 'is-down' : 'is-up'">
                <span class="landing-ray-card-change">
                  <svg class="landing-ray-card-arrow" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
                    <path :d="hoveredCoin.trendTone === 'down' ? 'M5 2v6M2.5 5.5L5 8l2.5-2.5' : 'M5 8V2M2.5 4.5L5 2l2.5 2.5'" />
                  </svg>
                  {{ percentFormat.format(hoveredCoin.ticker.changePercent) }}%
                </span>
                <span class="landing-ray-card-window">em 24 h</span>
              </div>
            </div>

            <div class="landing-ray-card-well" :class="hoveredCoin.trendTone === 'neutral' ? undefined : (hoveredCoin.trendTone === 'down' ? 'is-down' : 'is-up')">
              <svg class="landing-ray-card-chart" :viewBox="`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`" :width="SPARKLINE_WIDTH" :height="SPARKLINE_HEIGHT">
                <defs>
                  <linearGradient id="landing-ray-sparkline-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="currentColor" stop-opacity=".22" />
                    <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <template v-if="hoveredCoin.sparkline">
                  <line class="landing-ray-card-open" x1="2" :y1="hoveredCoin.sparkline.openY" :x2="SPARKLINE_WIDTH - 2" :y2="hoveredCoin.sparkline.openY" />
                  <path class="landing-ray-card-area" :d="hoveredCoin.sparkline.areaPath" fill="url(#landing-ray-sparkline-fill)" />
                  <path class="landing-ray-card-line" :d="hoveredCoin.sparkline.linePath" />
                  <circle class="landing-ray-card-halo" :cx="hoveredCoin.sparkline.lastPoint.x" :cy="hoveredCoin.sparkline.lastPoint.y" r="4.5" />
                  <circle class="landing-ray-card-point" :cx="hoveredCoin.sparkline.lastPoint.x" :cy="hoveredCoin.sparkline.lastPoint.y" r="2.2" />
                </template>
                <line v-else class="landing-ray-card-open" x1="2" :y1="SPARKLINE_HEIGHT / 2" :x2="SPARKLINE_WIDTH - 2" :y2="SPARKLINE_HEIGHT / 2" />
              </svg>
              <div class="landing-ray-card-bounds">
                <template v-if="hoveredCoin.range">
                  <span><b>Mín</b> {{ formatCoinPrice(hoveredCoin.range.low) }}</span>
                  <span><b>Máx</b> {{ formatCoinPrice(hoveredCoin.range.high) }}</span>
                </template>
                <span v-else class="landing-ray-card-bounds-empty">Faixa de 24 h indisponível</span>
              </div>
            </div>

            <footer class="landing-ray-card-footer">
              <span class="landing-ray-card-live">
                <LiveSignal :key="hoveredCoin.asset" class="landing-ray-card-signal" :is-live="!!hoveredCoin.ticker" :price="hoveredCoin.ticker?.price" />
                {{ hoveredCoin.ticker ? 'Ao vivo' : 'Aguardando' }}
              </span>
              <span class="landing-ray-card-source">Binance</span>
            </footer>
          </template>
        </article>
      </div>
    </div>

    <header class="landing-topbar" :style="{ opacity: 1 - doorReveal, visibility: doorReveal >= 1 ? 'hidden' : undefined }">
      <LabBrand />
      <UButton v-if="loggedIn" to="/painel" size="md" data-scramble-hover><span data-scramble-label>Abrir o laboratório</span></UButton>
      <!-- No celular vai para a página de login: o pulo de rolagem até o fim da landing deixava o Chrome
           com a barra de endereço desatualizada e a página descida até o primeiro toque. -->
      <UButton v-else :to="isNarrow ? '/entrar' : '#porta'" size="md" color="neutral" variant="outline" data-scramble-hover><span data-scramble-label>Pular introdução</span></UButton>
    </header>

    <main class="landing-stops">
      <section id="abertura" class="landing-stop landing-hero" :class="{ 'is-active': activeStop === 0 }" aria-labelledby="abertura-titulo">
        <div class="landing-block">
          <h1 id="abertura-titulo" class="landing-wordmark">
            <span class="sr-only">Prisma Lab</span>
            <AsciiWordmark :is-reduced="isReduced" />
          </h1>
          <p class="landing-lead">{{ opening!.title }}</p>
          <p class="landing-text">{{ opening!.text }}</p>
          <div class="landing-actions">
            <UButton to="#luz" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-down" data-scramble-hover><span data-scramble-label>Como funciona</span></UButton>
          </div>
        </div>
      </section>

      <section
        v-for="(stop, index) in stops" :id="stop.id" :key="stop.id"
        class="landing-stop" :class="{ 'is-active': activeStop === index + 1 }" :aria-labelledby="`${stop.id}-titulo`">
        <div class="landing-block">
          <h2 :id="`${stop.id}-titulo`" class="landing-title">
            <span data-scramble-text>{{ stop.title }}</span>
            <span class="landing-title-noise" data-scramble-noise aria-hidden="true">{{ stop.title }}</span>
          </h2>
          <p class="landing-text" data-read>{{ stop.text }}</p>

          <!-- Mercado: a cotação de agora, direto da Binance. Sem conexão, diz que está conectando. -->
          <p v-if="stop.id === 'luz'" class="landing-detail landing-ticker" data-detail aria-live="off">
            <LiveSignal class="landing-ticker-signal" :is-live="!!ticker" :price="ticker?.price" />
            <span class="landing-ticker-pair">{{ tickerPair }}</span>
            <template v-if="ticker">
              <span :ref="setTickerPrice" class="landing-ticker-price">{{ priceFormat.format(ticker.price) }}</span>
              <span class="landing-ticker-change" :class="ticker.changePercent >= 0 ? 'is-up' : 'is-down'">
                <span aria-hidden="true">{{ ticker.changePercent >= 0 ? '↑' : '↓' }}</span>
                <span class="sr-only">{{ ticker.changePercent >= 0 ? 'alta de' : 'queda de' }}</span>
                {{ percentFormat.format(ticker.changePercent) }}% em 24 h
              </span>
            </template>
            <span v-else class="landing-ticker-waiting">conectando à Binance</span>
          </p>

          <!-- Regras: uma condição de exemplo montada peça por peça. -->
          <div v-else-if="stop.id === 'prisma'" class="landing-detail" data-detail>
            <p class="sr-only">{{ RULE_EXAMPLE_LABEL }}</p>
            <div class="landing-rules" aria-hidden="true">
              <p v-for="rule in RULE_EXAMPLES" :key="rule.side" class="landing-rule" :data-side="rule.side">
                <template v-for="token in rule.tokens" :key="token.text">
                  <!-- O traço e o sinal quebram de linha juntos. -->
                  <span v-if="token.kind === 'signal'" class="landing-rule-outcome">
                    <span class="landing-rule-link" data-rule-link />
                    <span class="landing-rule-token" :data-kind="token.kind" data-rule-token>{{ token.text }}</span>
                  </span>
                  <span v-else class="landing-rule-token" :data-kind="token.kind" data-rule-token>{{ token.text }}</span>
                </template>
              </p>
            </div>
          </div>

          <!-- Espectro: um traço por moeda, nas cores do prisma, e a contagem até 40. -->
          <div v-else-if="stop.id === 'espectro'" class="landing-detail landing-spread" data-detail aria-hidden="true">
            <span class="landing-spread-count" :data-count="SPECTRUM_TICK_COUNT">{{ SPECTRUM_TICK_COUNT }}</span>
            <span class="landing-spread-body">
              <span class="landing-spectrum">
                <span v-for="(color, index) in spectrumTicks" :key="index" class="landing-spectrum-tick" :style="{ background: color }" data-spectrum-tick />
              </span>
              <span class="landing-spread-caption">moedas, as mesmas regras</span>
              <span class="landing-spread-legend">Cada raio é uma moeda: por ele saem do prisma os candles das últimas 24 h dela, como no feixe, ao vivo da Binance.<span class="landing-spread-hint"> Passe o cursor num raio para ver a cotação.</span></span>
            </span>
          </div>

          <!-- Teste: do histórico para a conta Demo. -->
          <div v-else-if="stop.id === 'teste'" class="landing-detail" data-detail>
            <p class="sr-only">Primeiro {{ TEST_STEPS[0]!.title }} {{ TEST_STEPS[0]!.caption }}, depois {{ TEST_STEPS[1]!.title }} {{ TEST_STEPS[1]!.caption }}.</p>
            <div class="landing-steps" aria-hidden="true">
              <template v-for="(step, index) in TEST_STEPS" :key="step.title">
                <span v-if="index" class="landing-steps-link" data-step-link />
                <span class="landing-step" data-step>
                  <strong>{{ step.title }}</strong>
                  <span>{{ step.caption }}</span>
                </span>
              </template>
            </div>
          </div>

          <dl v-if="stop.id === 'autoria'" class="landing-authorship">
            <div v-for="row in authorshipRows" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>

        </div>
      </section>

      <!-- Fim do voo: a tela de login de sempre, com o tecido de candles surgindo por trás. -->
      <section :id="door.id" class="landing-stop landing-door" :class="{ 'is-active': activeStop === STOP_COUNT - 1 }" :style="{ '--door-reveal': doorReveal }" aria-label="Entrar no laboratório">
        <AccessScreen v-if="hasDoor" :title="door.title" :description="door.text" :is-fabric-paused="!isDoorNear" is-embedded>
          <UButton v-if="loggedIn" to="/painel" size="lg" block>Abrir o laboratório</UButton>
          <GoogleSignInButton v-else to="/api/auth/google" />
        </AccessScreen>
      </section>
    </main>

    <nav class="landing-rail" aria-label="Paradas da página">
      <a v-for="(stop, index) in LANDING_STOPS" :key="stop.id" :href="`#${stop.id}`" :aria-current="activeStop === index ? 'step' : undefined">
        <span class="sr-only">{{ index === 0 ? 'Início' : stop.title }}</span>
      </a>
    </nav>

  </div>
</template>

<style scoped>
.landing { position: relative; isolation: isolate; min-height: 100dvh; background: var(--background); color: var(--text); }

.landing-skip { position: fixed; top: .75rem; left: .75rem; z-index: 30; padding: .5rem .85rem; border-radius: var(--control-radius); background: var(--accent); color: var(--on-accent); font-weight: 600; translate: 0 -200%; }
.landing-skip:focus-visible { translate: 0 0; }

/* Palco fixo: o canvas 3D ou, sem WebGL, o prisma em CSS. */
.landing-stage { position: fixed; inset: 0; z-index: -1; pointer-events: none; }
@supports (height: 100lvh) { .landing-stage { bottom: auto; height: 100lvh; } }
/* Enquanto o prisma está no centro, a abertura espera escondida; o GSAP a faz entrar. */
.is-intro-pending :is(.landing-topbar, .landing-hero .landing-block, .landing-rail) { visibility: hidden; }
/* Se o JavaScript não carregar (rede caindo, versão trocada no meio da visita), ninguém fica preso no
   loading: depois de 12 s ele some e o texto aparece. */
.landing:not(.is-mounted) :is(.landing-topbar, .landing-hero .landing-block, .landing-rail) { animation: landing-rescue 0s 12s forwards; }
.landing:not(.is-mounted) .prism-loader { animation: landing-rescue-loader 0s 12s forwards; }
@keyframes landing-rescue { to { visibility: visible; } }
@keyframes landing-rescue-loader { to { visibility: hidden; } }
/* Escurece o lado do texto para ele ler bem sobre o feixe e os raios. */
.landing-veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgb(7 8 10 / .82), rgb(7 8 10 / .35) 38%, transparent 60%),
    linear-gradient(0deg, rgb(7 8 10 / .7), transparent 22%),
    /* Escurecimento geral leve: nenhum ponto do fundo chega perto do branco do texto. */
    rgb(7 8 10 / .2);
  transition: opacity .9s ease;
}
/* Com a cena 3D acesa o véu vem desenhado nela: este em CSS, composto em 8 bits por cima do canvas,
   achatava os tons de preto e fazia anéis em volta da luz. Fica só para o fallback. */
.is-scene-ready .landing-veil { opacity: 0; }
/* Durante o loading: o véu (que em cima do fundo liso vira faixas de preto) fica apagado, e o canvas da
   cena acende de uma vez, ainda vazio, quando os símbolos partem. */
.is-loader-active .landing-veil { opacity: 0; transition: none; }
.is-loader-pending .landing-stage :deep(.prism-scene[data-ready]) { opacity: 0; }
.is-loader-assembling .landing-stage :deep(.prism-scene) { transition: none; }

.landing-topbar {
  position: fixed;
  inset: 0 0 auto;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: max(1rem, env(safe-area-inset-top)) var(--page-margin) 1rem;
  background: linear-gradient(180deg, rgb(7 8 10 / .75), transparent);
}

.landing-stop {
  min-height: 100svh;
  display: flex;
  align-items: center;
  padding: 6rem var(--page-margin) 4rem;
}
.landing-block { width: min(100%, 34rem); }
/* Paradas do meio sem cartão: o texto fica direto na cena, sobre o véu que ela mesma desenha do
   lado do texto, com uma sombra escura justa só para garantir a leitura quando um raio passa atrás.
   Com movimento, a rolagem leva o bloco (GSAP); com "reduzir movimento", a parada fora de foco só
   apaga, sem sumir. A autoria não apaga: fica na tela enquanto o login acende por trás. */
.landing-stop:not(.landing-hero, .landing-door) .landing-block { width: min(100%, 38rem); text-shadow: 0 1px 2px rgb(7 8 10 / .9), 0 0 24px rgb(7 8 10 / .75); will-change: transform, opacity, filter; }
.is-reduced .landing-block { will-change: auto; transition: opacity .5s cubic-bezier(.16, 1, .3, 1); }
.is-reduced .landing-stop:not(.is-active, #autoria) .landing-block { opacity: .45; }

.landing-wordmark {
  margin-bottom: 1.5rem;
  color: var(--text);
  filter: drop-shadow(0 0 18px rgb(255 255 255 / .12));
}
.landing-hero { align-items: flex-end; }
.landing-lead { max-width: 22ch; margin-bottom: 1rem; font-size: clamp(1.5rem, 2.6vw, 2.125rem); font-weight: 600; line-height: 1.12; letter-spacing: -.03em; text-wrap: balance; }
.landing-stop h2 { max-width: 20ch; margin-bottom: 1rem; font-size: clamp(2rem, 4.4vw, 3.5rem); font-weight: 640; line-height: 1.02; letter-spacing: -.045em; text-wrap: balance; }
/* Scramble: o texto real segura a caixa e some só enquanto a camada de ruído, por cima e na mesma
   largura, se decodifica. */
.landing-title { position: relative; }
.landing-title-noise { position: absolute; inset: 0; visibility: hidden; }
/* Largura travada na da palavra real (inline-block mantém a linha de base e as quebras do título). */
.landing-title-noise-word { display: inline-block; white-space: nowrap; }
.landing-title.is-scrambling [data-scramble-text] { visibility: hidden; }
.landing-title.is-scrambling .landing-title-noise { visibility: visible; }
[data-scramble-label] { display: inline-block; white-space: nowrap; text-align: left; }
.landing-text { max-width: 46ch; color: var(--muted-text); font-size: 1.0625rem; line-height: 1.6; text-wrap: pretty; }
/* Leitura: cada palavra acende quando a rolagem passa por ela (--read 0..1 no parágrafo, --i na
   palavra); sem JavaScript ou com "reduzir movimento" --read não existe e tudo fica aceso. */
.landing-text :deep(.landing-word) { opacity: clamp(.2, calc((var(--read, 1) * (var(--word-count, 1) + 4) - var(--i, 0)) / 4), 1); }

/* Mercado no leque: cartão de vidro lapidado do raio sob o cursor (posição e flip vêm da cena a cada quadro). */
.landing-marks { position: absolute; inset: 0; overflow: hidden; opacity: var(--marks-opacity, 0); }
.landing-marks .is-up { color: var(--green); }
.landing-marks .is-down { color: var(--red); }
.landing-ray-card {
  --ray-rgb: 127 224 187;
  --ray-edge: 0%;
  --ray-wash-angle: 90deg;
  position: absolute;
  top: 0;
  left: 0;
  isolation: isolate;
  width: 15.25rem;
  display: grid;
  gap: .5625rem;
  padding: .75rem .8125rem .625rem .9375rem;
  border: 1px solid rgb(255 255 255 / .11);
  border-radius: .75rem;
  background:
    linear-gradient(var(--ray-wash-angle), rgb(var(--ray-rgb) / .11), transparent 38%),
    color-mix(in oklab, #0a0b0e 78%, transparent);
  backdrop-filter: blur(24px) saturate(1.4);
  -webkit-backdrop-filter: blur(24px) saturate(1.4);
  box-shadow:
    0 1px 0 rgb(255 255 255 / .1) inset,
    0 20px 44px -14px rgb(0 0 0 / .85),
    0 4px 10px rgb(0 0 0 / .5);
  font-family: var(--font-sans);
  color: var(--text);
  translate: 0 -50%;
  scale: .985;
  opacity: 0;
  transition: opacity .15s ease, scale .18s cubic-bezier(.16, 1, .3, 1);
  pointer-events: none;
  will-change: transform, opacity;
}
/* Vidro líquido (Chromium): a borda refrata o canvas pelo filtro SVG e o miolo fica quase nítido,
   então o fundo escurece menos para a lente aparecer; o texto segue legível pelo véu de 45 %. */
.landing-ray-card.is-liquid {
  background:
    linear-gradient(var(--ray-wash-angle), rgb(var(--ray-rgb) / .1), transparent 38%),
    color-mix(in oklab, #0a0b0e 45%, transparent);
  backdrop-filter: url(#ray-card-glass);
  box-shadow:
    0 1px 0 rgb(255 255 255 / .16) inset,
    0 -1px 0 rgb(255 255 255 / .04) inset,
    0 20px 44px -14px rgb(0 0 0 / .85),
    0 4px 10px rgb(0 0 0 / .5);
}
.landing-ray-card.is-flipped {
  --ray-edge: 100%;
  --ray-wash-angle: 270deg;
  padding-inline: .8125rem .9375rem;
}
.landing-ray-card.is-shown {
  opacity: 1;
  scale: 1;
}
/* Borda óptica de 1 px acesa na lateral voltada para o raio (espelha com .is-flipped), no mesmo
   princípio de multiplicação da borda viva do laboratório. */
.landing-ray-card::before {
  position: absolute;
  inset: -1px;
  padding: 1px;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  background:
    radial-gradient(2rem 4rem at var(--ray-edge) 50%, rgb(255 255 255 / .48), transparent 72%),
    radial-gradient(6.5rem 8.5rem at var(--ray-edge) 50%, #fff 0%, #8c8c8c 42%, #000 84%),
    linear-gradient(180deg, rgb(var(--ray-rgb)), rgb(var(--ray-rgb)));
  background-blend-mode: normal, multiply, normal;
  mix-blend-mode: screen;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-clip: content-box, border-box;
  mask-composite: exclude;
}
@supports not ((mask-composite: exclude) or (-webkit-mask-composite: xor)) {
  .landing-ray-card::before { display: none; }
}
.landing-ray-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  padding-bottom: .5rem;
  border-bottom: 1px solid rgb(255 255 255 / .065);
}
.landing-ray-card-identity {
  display: flex;
  align-items: center;
  gap: .45rem;
  min-width: 0;
}
.landing-ray-card-identity :deep(.coin-avatar) {
  width: 1.25rem;
  height: 1.25rem;
  font-size: .625rem;
  border-color: rgb(255 255 255 / .18);
  box-shadow: none;
}
.landing-ray-card-pair {
  font-size: .78125rem;
  letter-spacing: -.01em;
  white-space: nowrap;
}
.landing-ray-card-pair strong { font-weight: 600; color: var(--text); }
.landing-ray-card-pair span { font-weight: 450; color: var(--dimmed); }
.landing-ray-card-rank {
  flex: none;
  padding: .125rem .375rem;
  border: 1px solid rgb(255 255 255 / .08);
  border-radius: .3125rem;
  background: rgb(255 255 255 / .045);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: .625rem;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}
.landing-ray-card-metrics {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: .625rem;
  min-height: 2.35rem;
}
.landing-ray-card-primary {
  display: grid;
  gap: .15rem;
  min-width: 0;
  flex: 1 1 auto;
}
.landing-ray-card-price {
  color: var(--text);
  font-size: 1.375rem;
  font-weight: 580;
  line-height: 1.05;
  letter-spacing: -.03em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.landing-ray-card-price.is-compact { font-size: 1.125rem; }
.landing-ray-card-name {
  color: var(--muted);
  font-size: .6875rem;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.landing-ray-card-delta {
  display: grid;
  justify-items: end;
  gap: .1rem;
  flex: none;
  white-space: nowrap;
}
.landing-ray-card-change {
  display: inline-flex;
  align-items: center;
  gap: .2rem;
  font-family: var(--font-mono);
  font-size: .78125rem;
  font-weight: 560;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.landing-ray-card-arrow {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.landing-ray-card-window {
  color: var(--dimmed);
  font-size: .625rem;
  line-height: 1.2;
}
.landing-ray-card-well {
  display: grid;
  gap: .25rem;
  padding: .45rem .5rem .4rem;
  border: 1px solid rgb(255 255 255 / .06);
  border-radius: .4375rem;
  background: rgb(0 0 0 / .36);
  color: var(--muted);
  box-shadow: 0 1px 4px rgb(0 0 0 / .45) inset;
}
.landing-ray-card-chart {
  display: block;
  width: 100%;
  height: 2.375rem;
  overflow: visible;
}
.landing-ray-card-open {
  stroke: rgb(255 255 255 / .16);
  stroke-width: 1;
  stroke-dasharray: 2.5 3;
}
.landing-ray-card-line {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.landing-ray-card-halo { fill: currentColor; opacity: .22; }
.landing-ray-card-point { fill: currentColor; }
.landing-ray-card-bounds {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .35rem;
  min-height: .85rem;
  font-family: var(--font-mono);
  font-size: .59375rem;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  white-space: nowrap;
}
.landing-ray-card-bounds b { color: var(--dimmed); font-weight: 450; }
.landing-ray-card-bounds-empty { color: var(--dimmed); font-family: var(--font-sans); }
.landing-ray-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  font-size: .625rem;
  color: var(--dimmed);
}
.landing-ray-card-live {
  display: inline-flex;
  align-items: center;
  gap: .3125rem;
  color: var(--muted);
}
.landing-ray-card-signal { width: 20px; height: 10px; color: var(--dimmed); }
.landing-ray-card-signal.is-live { color: var(--accent); }
.landing-ray-card-source { color: var(--dimmed); }
.is-reduced .landing-ray-card { scale: 1; transition: opacity .1s linear; }
@media (prefers-reduced-motion: reduce) {
  .landing-ray-card { scale: 1; transition: opacity .1s linear; }
}

/* Detalhe de cada parada, embaixo do parágrafo. */
.landing-detail { margin-top: 1.75rem; }
.landing-ticker { display: flex; flex-wrap: wrap; align-items: baseline; gap: .35rem .9rem; font-family: var(--font-mono); font-size: .875rem; color: var(--muted); font-variant-numeric: tabular-nums; }
/* O triângulo se alinha ao texto da parada; o feixe entra pela margem. */
.landing-ticker-signal { align-self: center; margin-inline: -7px -5px; color: var(--dimmed); }
.landing-ticker-signal.is-live { color: var(--accent); }
.landing-ticker-pair { letter-spacing: .04em; }
.landing-ticker-price { color: var(--text); font-size: 1.375rem; font-weight: 500; letter-spacing: -.02em; }
.landing-ticker-change.is-up { color: var(--green); }
.landing-ticker-change.is-down { color: var(--red); }
.landing-ticker-waiting { color: var(--dimmed); }

.landing-rule { display: flex; flex-wrap: wrap; align-items: center; gap: .55rem .6rem; font-family: var(--font-mono); font-size: .9375rem; }
.landing-rule-token { white-space: pre; }
.landing-rule-token[data-kind="condition"] { padding: .3rem .6rem; border-radius: .4rem; background: rgb(255 255 255 / .06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / .1); color: var(--text); }
.landing-rule-token[data-kind="operator"] { color: var(--amber); font-weight: 600; }
.landing-rule-token[data-kind="signal"] { color: var(--accent); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.landing-rule-outcome { display: inline-flex; align-items: center; gap: .6rem; }
.landing-rule-link { width: 1.75rem; height: 1px; background: linear-gradient(90deg, rgb(255 255 255 / .2), var(--accent)); }
.landing-rules { display: grid; gap: .8rem; }
.landing-rule[data-side="sell"] .landing-rule-token[data-kind="signal"] { color: var(--red); }
.landing-rule[data-side="sell"] .landing-rule-link { background: linear-gradient(90deg, rgb(255 255 255 / .2), var(--red)); }

.landing-spread { display: flex; align-items: center; gap: 1.1rem; }
.landing-spread-count { min-width: 2ch; font-family: var(--font-mono); font-size: clamp(2.5rem, 4.6vw, 3.5rem); font-weight: 500; line-height: 1; letter-spacing: -.05em; font-variant-numeric: tabular-nums; }
.landing-spread-body { display: grid; gap: .55rem; }
.landing-spectrum { display: flex; align-items: flex-end; gap: 3px; height: 1.6rem; }
.landing-spectrum-tick { width: 3px; height: 100%; border-radius: 1px; opacity: .9; }
.landing-spectrum-tick:nth-child(3n + 2) { height: 70%; }
.landing-spectrum-tick:nth-child(5n + 4) { height: 45%; }
.landing-spread-caption { color: var(--muted); font-size: .875rem; }
.landing-spread-legend { max-width: 30ch; color: var(--dimmed); font-size: .8125rem; line-height: 1.45; }
/* Sem cursor (toque) não há o que passar por cima do raio. */
@media not (hover: hover) { .landing-spread-hint { display: none; } }

.landing-steps { display: flex; align-items: center; gap: .9rem; }
.landing-step { display: grid; gap: .15rem; }
.landing-step strong { font-weight: 600; color: var(--text); }
.landing-step span { color: var(--muted); font-size: .875rem; }
.landing-steps-link { position: relative; flex: 0 1 4.5rem; min-width: 2rem; height: 1px; background: linear-gradient(90deg, rgb(255 255 255 / .15), rgb(255 255 255 / .6)); }
.landing-steps-link::after { content: ""; position: absolute; right: -1px; top: 50%; width: .4rem; height: .4rem; border-top: 1px solid rgb(255 255 255 / .6); border-right: 1px solid rgb(255 255 255 / .6); translate: 0 -50%; rotate: 45deg; }

.landing-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1rem; margin-top: 2rem; }

/* A porta é a tela de login inteira: sem padding nem véu próprios, fundo transparente para o
   prisma esmaecer por trás enquanto o tecido de candles acende. Sem o isolamento da tela de login,
   o tecido e o véu (fixos, z-index -1) ficam atrás do texto da landing, e não por cima do cartão
   da autoria. */
.landing-door { display: block; min-height: 100dvh; padding: 0; }
.landing-door :deep(.access-screen) { background: transparent; isolation: auto; }
.landing-door :deep(:is(.candle-fabric-host, .access-veil)) { opacity: var(--door-reveal, 0); }
/* No celular o Chrome desloca o que é fixo na tela pela altura da barra de endereço depois do pulo
   até o login, e sobrava uma faixa vazia em cima do tecido. O tecido e o véu continuam fixos (acendem
   por inteiro com a rolagem, sem borda), mas passam 6rem da tela em cima e embaixo: deslocados pela
   barra, ainda cobrem o topo. O tecido mede a própria posição e mantém o cartão e a luz no lugar. */
.landing-door :deep(:is(.candle-fabric-host, .access-veil)) { inset: -6rem 0; }
@supports (height: 100lvh) {
  .landing-door :deep(.candle-fabric-host) { bottom: auto; height: calc(100lvh + 12rem); }
}
.landing-door:not(.is-active) .landing-block { opacity: 1; }

.landing-authorship { display: grid; gap: .1rem; margin-top: 2rem; border-top: 1px solid var(--line); }
.landing-authorship > div { display: grid; grid-template-columns: 7.5rem 1fr; gap: 1rem; padding: .8rem 0; border-bottom: 1px solid var(--soft-line); }
.landing-authorship dt { color: var(--muted-text); font-size: .875rem; }
.landing-authorship dd { color: var(--text); font-weight: 520; }

/* Trilho das paradas: mostra onde se está no voo e leva direto a qualquer parada. */
.landing-rail { position: fixed; top: 50%; right: max(.75rem, calc(var(--page-margin) / 2)); z-index: 20; display: grid; gap: .25rem; translate: 0 -50%; }
.landing-rail a { display: grid; place-items: center; width: 2rem; height: 1.75rem; border-radius: .5rem; }
.landing-rail a::before { content: ""; width: .375rem; height: .375rem; border-radius: 50%; background: rgb(255 255 255 / .28); transition: background-color .2s ease, scale .2s ease; }
.landing-rail a:hover::before { background: rgb(255 255 255 / .6); }
.landing-rail a[aria-current]::before { background: var(--accent); scale: 1.5; }
.landing-rail a:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }


/* Celular: a cena fica em cima, o texto embaixo, com o véu de baixo para cima. */
@media (max-width: 720px) {
  .landing-stop { align-items: flex-end; padding-bottom: 5rem; }
  .landing-veil { background: linear-gradient(0deg, rgb(7 8 10 / .92), rgb(7 8 10 / .6) 45%, transparent 70%); }
  .landing-rail { display: none; }
  .landing-door { padding: 0; }
  .landing-authorship > div { grid-template-columns: 1fr; gap: .15rem; }
  .landing-marks { display: none; }
  .landing-detail { margin-top: 1.25rem; }
  .landing-spectrum { display: none; }
  /* Leitura no celular: nenhum texto abaixo de 15 px e os textos de apoio no cinza mais claro. */
  .landing-text { font-size: 1rem; line-height: 1.55; }
  .landing-ticker { font-size: .9375rem; }
  /* O 40 e "moedas, as mesmas regras" lado a lado, como uma frase só; a legenda vem embaixo, na largura toda. */
  .landing-spread { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: .75rem .9rem; }
  .landing-spread-body { display: contents; }
  .landing-spread-legend { grid-column: 1 / -1; }
  .landing-spread-caption { color: var(--text); font-size: 1rem; }
  .landing-spread-legend { max-width: none; color: var(--muted); font-size: .9375rem; line-height: 1.5; }
  .landing-steps { gap: 1.25rem; }
  .landing-step span { font-size: .9375rem; }
  /* Na tela em pé o prisma passa por trás do texto: cada bloco ganha o mesmo fundo escuro, que some
     em cima e embaixo, de borda a borda da tela, para os glifos não disputarem com as letras. */
  .landing-stop:not(.landing-door) .landing-block { position: relative; isolation: isolate; }
  .landing-stop:not(.landing-door) .landing-block::before {
    position: absolute;
    inset: -2.5rem calc(-1 * var(--page-margin)) -1.5rem;
    z-index: -1;
    content: '';
    pointer-events: none;
    background: rgb(7 8 10 / .93);
    mask-image: linear-gradient(180deg, transparent, #000 2.5rem, #000 calc(100% - 1.5rem), transparent);
  }
  /* As duas regras com a mesma estrutura: condições numa linha, o traço e o sinal sempre na linha de baixo. */
  .landing-rule-outcome { flex-basis: 100%; }
}
</style>
