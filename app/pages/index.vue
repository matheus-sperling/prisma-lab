<script setup lang="ts">
// Landing pública: vitrine da pesquisa e porta do laboratório. Um canvas fixo com a cena do prisma
// fica atrás do texto; a rolagem leva a câmera pelas 7 paradas. Resultados só dentro do lab.
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import type { ComponentPublicInstance } from 'vue'
import 'lenis/dist/lenis.css'
import { releaseChoreography } from '~/composables/choreography'
import { STOP_COUNT } from '~/utils/prism-scene/model'
import type { PrismScreenRect } from '~/utils/prism-scene/engine'

definePageMeta({ layout: false })
useSeoMeta({
  title: LANDING_SEO.title,
  description: LANDING_SEO.description,
  ogTitle: LANDING_SEO.title,
  ogDescription: LANDING_SEO.description,
  ogType: 'website',
})

// Sem JavaScript a abertura nunca roda: some com o prisma em ASCII e mostra o texto de uma vez.
useHead({ noscript: [{ innerHTML: '<style>.landing-loader{display:none!important}.is-intro-pending :is(.landing-topbar,.landing-block,.landing-rail){visibility:visible!important}</style>' }] })

const { loggedIn } = useUserSession()
// Só a primeira renderização do documento pode ser um recarregamento; chegar por navegação interna
// (ao sair do laboratório) nunca é, mesmo que o documento tenha sido recarregado antes em outra página.
const isDocumentStart = import.meta.client && useNuxtApp().isHydrating === true
const router = useRouter()
const [opening, ...middleStops] = LANDING_STOPS
// A última parada não é um bloco de texto: é a própria tela de login, que entra no fim do voo.
const door = middleStops.pop()!
const stops = middleStops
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
 * Abertura: o prisma em ASCII fica reto no centro enquanto a cena baixa e, quando ela acende,
 * desliza até o lugar do prisma 3D; só então a landing entra (isIntroDone).
 */
const isIntroDone = ref(false)
const hasLoader = ref(true)
const loader = ref<ComponentPublicInstance | null>(null)
/** Parada (0..6) em que a tela de login começa a tomar o lugar do prisma: depois da autoria sair de foco. */
const DOOR_REVEAL_START = STOP_COUNT - 1.8
/** 0..1: quanto a tela de login já tomou o lugar do prisma (do fim da autoria até a porta). */
const doorReveal = computed(() => Math.min(1, Math.max(0, progress.value * (STOP_COUNT - 1) - DOOR_REVEAL_START) / (STOP_COUNT - 1 - DOOR_REVEAL_START)))
// O tecido de candles do login só monta perto do fim, para não rodar dois WebGL a página toda.
const hasDoor = ref(false)
watch(() => activeStop.value >= STOP_COUNT - 2 || doorReveal.value > 0, (isNear) => { if (isNear) hasDoor.value = true })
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

/** Rolagem suave na landing (Lenis), ligada ao relógio do GSAP. "Reduzir movimento" fica sem ela. */
function setupSmoothScroll() {
  stopSmoothScroll()
  if (isReduced.value) return
  lenis = new Lenis({ lerp: .1, anchors: false })
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add(handleTick)
  gsap.ticker.lagSmoothing(0)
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
    // O login acabou de entrar na página: o Lenis e o ScrollTrigger ainda guardam a altura antiga
    // e parariam o pulo antes do fim.
    lenis?.resize()
    ScrollTrigger.refresh()
  }
  const target = document.getElementById(id)
  if (!root || !target) return
  history.replaceState(history.state, '', `#${id}`)
  const focusDoor = () => {
    if (isDoor) target.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus({ preventScroll: true })
  }
  // A porta não voa: atravessar as 7 paradas até o login demora e engasga. A tela esmaece, pula
  // direto para o fim (com a câmera já lá, sem o scrub correr as cenas por trás) e acende.
  if (!lenis || isDoor) {
    await gsap.to(root, { autoAlpha: 0, duration: .25, ease: 'power1.in' })
    // A porta é o fim da página: vai até o último pixel, não só até o topo da seção.
    if (isDoor) {
      if (lenis) lenis.scrollTo(lenis.limit, { immediate: true, force: true })
      else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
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
  const root = page.value
  if (!root) return
  context = gsap.context(() => {
    const track = root.querySelector('.landing-stops')
    const sections = gsap.utils.toArray<HTMLElement>('.landing-stop', root)
    sections.forEach((section, index) => {
      ScrollTrigger.create({
        trigger: section,
        start: 'top 55%',
        end: 'bottom 45%',
        onToggle: (self) => { if (self.isActive) activeStop.value = index },
      })
    })
    if (isReduced.value) return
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

watch(activeStop, (stop) => {
  if (isReduced.value) progress.value = stop / (STOP_COUNT - 1)
})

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

/** Tempo mínimo do prisma em ASCII na tela, desde o início da navegação: não pisca em rede rápida. */
const MIN_LOADER_MS = 900
/** Sem a cena nem o fallback até aqui (rede travada), segue com o prisma em CSS. */
const LOADER_TIMEOUT_MS = 10000
const MOVE_SECONDS = 1.1
let introTimeline: gsap.core.Timeline | undefined
let loaderTimer: ReturnType<typeof setTimeout> | undefined
let isIntroStarted = false

/** Vidro do prisma em CSS: mesmas medidas do PrismFallback (--size, --center-x, --center-y). */
function getFallbackGlassRect(): PrismScreenRect {
  const isNarrow = matchMedia('(max-width: 720px)').matches
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const width = isNarrow ? innerWidth * .58 : Math.min(innerWidth * .3, 24 * rem)
  const height = width * .866
  const centerY = innerHeight * (isNarrow ? .3 : .46)
  return { left: innerWidth * (isNarrow ? .5 : .66) - width / 2, top: centerY - height * .62, width, height }
}

/**
 * Leva o prisma em ASCII do centro até o prisma de verdade (3D, ou o de CSS no fallback): mesma
 * altura e mesmo centro. Perto do pouso o ASCII esmaece, a cena acende por baixo e a abertura entra.
 * Com "reduzir movimento" não há voo: o ASCII esmaece no lugar.
 */
async function playIntro(target: PrismScreenRect) {
  if (isIntroStarted) return
  isIntroStarted = true
  clearTimeout(loaderTimer)
  const wait = MIN_LOADER_MS - performance.now()
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
  const root = page.value
  const element = loader.value?.$el as HTMLElement | undefined
  const finish = () => {
    isIntroDone.value = true
    if (root) openingContext = enterOpening(root)
  }
  if (!element || !root) {
    finish()
    hasLoader.value = false
    return
  }
  const box = element.getBoundingClientRect()
  const isMoving = !isReduced.value && box.height > 0 && target.height > 0
  const landAt = isMoving ? MOVE_SECONDS * .72 : 0
  introTimeline = gsap.timeline({ onComplete: () => { hasLoader.value = false } })
  if (isMoving) {
    introTimeline.to(element, {
      x: target.left + target.width / 2 - (box.left + box.width / 2),
      y: target.top + target.height / 2 - (box.top + box.height / 2),
      scale: target.height / box.height,
      duration: MOVE_SECONDS,
      ease: 'expo.inOut',
    }, 0)
  }
  introTimeline.call(finish, [], landAt)
  introTimeline.to(element, { autoAlpha: 0, duration: isMoving ? .5 : .4, ease: 'power1.out' }, landAt)
}

function handleSceneReady(prismRect: PrismScreenRect) {
  isSceneReady.value = true
  void playIntro(prismRect)
}

function handleSceneFallback() {
  hasFallback.value = true
  isSceneReady.value = false
  void playIntro(getFallbackGlassRect())
}

let openingContext: gsap.Context | undefined
let previousScrollRestoration: ScrollRestoration | undefined
onMounted(() => {
  gsap.registerPlugin(ScrollTrigger, SplitText)
  // Recarregar começa o voo do início, mesmo parado na porta: sem isso o navegador devolve a rolagem
  // do meio, a cena abre no meio e o login do fim aparece sem a entrada. Quem chega por âncora
  // (#porta ao sair do laboratório) vai direto a ela.
  previousScrollRestoration = history.scrollRestoration
  history.scrollRestoration = 'manual'
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const start = getLandingStart({ hash: location.hash, doorId: door.id, isReload: isDocumentStart && navigation?.type === 'reload' })
  if (start === 'top') {
    // Pelo roteador, não pelo history: senão o vue-router devolve a âncora no próximo popstate.
    if (location.hash) void router.replace({ hash: '' })
    window.scrollTo(0, 0)
  }
  const root = page.value
  releaseChoreography()
  reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')
  isReduced.value = reducedQuery.matches
  reducedQuery.addEventListener('change', handleReducedChange)
  root?.addEventListener('click', handleAnchorClick, { capture: true })
  setupSmoothScroll()
  setupScroll()
  // Chegou pedindo o login do fim (ao sair do laboratório ou por link com #porta): pula direto.
  if (start === 'door') {
    // Sem mostrar a abertura antes: a página já começa apagada e acende no login, sem o prisma em ASCII.
    if (root) gsap.set(root, { autoAlpha: 0 })
    isIntroStarted = true
    isIntroDone.value = true
    hasLoader.value = false
    void flyTo(door.id)
  }
  else {
    loaderTimer = setTimeout(handleSceneFallback, LOADER_TIMEOUT_MS)
  }
  // Fontes e imagens mudam a altura das seções: recalcula os gatilhos quando terminarem.
  document.fonts?.ready.then(() => ScrollTrigger.refresh())
  if (import.meta.dev) {
    const missing = getMissingAuthorship(AUTHORSHIP)
    if (missing.length) console.warn(`[landing] Autoria ainda provisória: ${missing.join(', ')} (app/utils/landing-content.ts)`)
  }
})

onBeforeUnmount(() => {
  if (previousScrollRestoration) history.scrollRestoration = previousScrollRestoration
  reducedQuery?.removeEventListener('change', handleReducedChange)
  page.value?.removeEventListener('click', handleAnchorClick, { capture: true })
  stopSmoothScroll()
  clearTimeout(loaderTimer)
  introTimeline?.kill()
  openingContext?.revert()
  context?.revert()
})
</script>

<template>
  <div ref="page" class="landing" :class="{ 'is-scene-ready': isSceneReady, 'is-intro-pending': !isIntroDone }">
    <a class="landing-skip" href="#porta">Pular para a entrada do laboratório</a>

    <div class="landing-stage" aria-hidden="true" :style="{ opacity: 1 - doorReveal }">
      <PrismFallback v-if="hasFallback" class="landing-fallback" :is-figure-visible="isIntroDone" />
      <PrismSceneCanvas v-else :progress="progress" :is-reduced="isReduced" :is-paused="doorReveal >= 1" @ready="handleSceneReady" @fallback="handleSceneFallback" />
      <div class="landing-veil" />
      <div v-if="hasLoader" class="landing-loader">
        <PrismLoader ref="loader" />
      </div>
    </div>

    <header class="landing-topbar" :style="{ opacity: 1 - doorReveal, visibility: doorReveal >= 1 ? 'hidden' : undefined }">
      <LabBrand />
      <UButton v-if="loggedIn" to="/painel" size="md" trailing-icon="i-lucide-arrow-right">Abrir o laboratório</UButton>
      <UButton v-else to="#porta" size="md" color="neutral" variant="outline">Pular introdução</UButton>
    </header>

    <main class="landing-stops">
      <section id="abertura" class="landing-stop landing-hero" :class="{ 'is-active': activeStop === 0 }" aria-labelledby="abertura-titulo">
        <div class="landing-block">
          <h1 id="abertura-titulo" class="landing-wordmark">Prisma Lab</h1>
          <p class="landing-lead">{{ opening!.title }}</p>
          <p class="landing-text">{{ opening!.text }}</p>
          <div class="landing-actions">
            <UButton to="#luz" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-down">Como funciona</UButton>
          </div>
        </div>
      </section>

      <section
        v-for="(stop, index) in stops" :id="stop.id" :key="stop.id"
        class="landing-stop" :class="{ 'is-active': activeStop === index + 1 }" :aria-labelledby="`${stop.id}-titulo`">
        <div class="landing-block">
          <h2 :id="`${stop.id}-titulo`">{{ stop.title }}</h2>
          <p class="landing-text">{{ stop.text }}</p>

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
        <AccessScreen v-if="hasDoor" :title="door.title" :description="door.text" is-embedded>
          <UButton v-if="loggedIn" to="/painel" size="lg" block trailing-icon="i-lucide-arrow-right">Abrir o laboratório</UButton>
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

/* Palco fixo: o canvas 3D (ou o prisma em CSS, sem WebGL) e, na abertura, o prisma em ASCII por cima. */
.landing-stage { position: fixed; inset: 0; z-index: -1; pointer-events: none; }
@supports (height: 100lvh) { .landing-stage { bottom: auto; height: 100lvh; } }
.landing-loader { position: absolute; inset: 0; display: grid; place-items: center; }
/* A cena 3D só acende quando o prisma em ASCII pousa no lugar dela (ver playIntro). */
.is-intro-pending .landing-stage :deep(.prism-scene[data-ready]) { opacity: 0; }
/* Enquanto o prisma em ASCII está no centro, a abertura espera escondida; o GSAP a faz entrar. */
.is-intro-pending :is(.landing-topbar, .landing-hero .landing-block, .landing-rail) { visibility: hidden; }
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
.landing-block { width: min(100%, 34rem); transition: opacity .5s cubic-bezier(.16, 1, .3, 1), translate .5s cubic-bezier(.16, 1, .3, 1); }
/* A parada fora de foco apaga, sem sumir: quem rola rápido ainda lê. A autoria não apaga: ela
   fica na tela enquanto o login acende por trás. */
.landing-stop:not(.is-active, #autoria) .landing-block { opacity: .45; }
/* Texto sobre a cena: um painel de vidro escuro atrás, para ler bem com qualquer coisa passando
   por trás (feixe, raios, moedas). A abertura e a porta têm composição própria. */
.landing-stop:not(.landing-hero, .landing-door) .landing-block {
  padding: clamp(1.25rem, 2.6vw, 2rem);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: rgb(7 8 10 / .86);
  -webkit-backdrop-filter: blur(16px) saturate(1.2);
  backdrop-filter: blur(16px) saturate(1.2);
  box-shadow: var(--floating-shadow);
}

.landing-wordmark {
  margin-bottom: 1.5rem;
  font-family: var(--font-mono);
  font-size: clamp(3rem, 7.5vw, 6.25rem);
  font-weight: 800;
  line-height: .9;
  letter-spacing: -.02em;
  text-transform: uppercase;
  /* Letreiro de LED: o texto vira uma grade de pontos acesos (o texto real continua no DOM). */
  background: radial-gradient(circle, var(--text) 42%, transparent 48%) 0 0 / .1em .1em;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 18px rgb(255 255 255 / .12));
}
.landing-hero { align-items: flex-end; }
.landing-lead { max-width: 22ch; margin-bottom: 1rem; font-size: clamp(1.5rem, 2.6vw, 2.125rem); font-weight: 600; line-height: 1.12; letter-spacing: -.03em; text-wrap: balance; }
.landing-stop h2 { max-width: 20ch; margin-bottom: 1rem; font-size: clamp(2rem, 4.4vw, 3.5rem); font-weight: 640; line-height: 1.02; letter-spacing: -.045em; text-wrap: balance; }
.landing-text { max-width: 46ch; color: var(--muted-text); font-size: 1.0625rem; line-height: 1.6; text-wrap: pretty; }
.landing-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1rem; margin-top: 2rem; }

/* A porta é a tela de login inteira: sem padding nem véu próprios, fundo transparente para o
   prisma esmaecer por trás enquanto o tecido de candles acende. Sem o isolamento da tela de login,
   o tecido e o véu (fixos, z-index -1) ficam atrás do texto da landing, e não por cima do cartão
   da autoria. */
.landing-door { display: block; min-height: 100dvh; padding: 0; }
.landing-door :deep(.access-screen) { background: transparent; isolation: auto; }
.landing-door :deep(:is(.candle-fabric-host, .access-veil)) { opacity: var(--door-reveal, 0); }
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
}
</style>
