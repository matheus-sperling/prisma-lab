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
import { SUAVIZACAO_BLOCO, SUAVIZACAO_TEXTO, ALVOS_INTERNOS, MAXIMO_LINHAS, separarDobra, intervaloCascata } from '../utils/coreografia'
import { EVENTO_CHOQUE } from '../utils/tecido-candles/modelo'

/** Só as propriedades que a coreografia escreve: as variáveis da borda viva (--luz-x…) ficam. */
const LIMPAR = 'opacity,visibility,transform,translate,rotate,scale,filter'
const CONTEINERES = '.pagina-pilha, .detalhe-disposicao, .configuracoes-conteudo, .grafico-disposicao, .grade-inferior, .pagina-mercado-ao-vivo'

let registrado = false
let pagina: gsap.Context | undefined
let observadores: ResizeObserver[] = []

function desconectar() {
  for (const observador of observadores) observador.disconnect()
  observadores = []
}

function preparar(): boolean {
  if (import.meta.server) return false
  if (!registrado) {
    gsap.registerPlugin(ScrollTrigger, ScrollToPlugin, SplitText)
    registrado = true
  }
  return true
}

/** Libera a guarda do HTML do servidor ([data-coreografia=pendente]), que esconde a tela até aqui. */
export function liberarCoreografia() {
  if (import.meta.client) delete document.documentElement.dataset.coreografia
}

/** Blocos de uma página: filhos dos contêineres de layout, abrindo os contêineres aninhados. */
function coletarBlocos(pai: Element): HTMLElement[] {
  const blocos: HTMLElement[] = []
  for (const filho of Array.from(pai.children) as HTMLElement[]) {
    if (filho.matches('.pagina-cabecalho, script, style')) continue
    if (filho.matches(CONTEINERES)) blocos.push(...coletarBlocos(filho))
    else blocos.push(filho)
  }
  return blocos
}

function alvosInternos(blocos: HTMLElement[]): HTMLElement[] {
  return blocos.flatMap(bloco => [
    ...Array.from(bloco.querySelectorAll<HTMLElement>(ALVOS_INTERNOS.join(','))),
    ...Array.from(bloco.querySelectorAll<HTMLElement>('tbody tr')).slice(0, MAXIMO_LINHAS),
  ])
}

/** Painéis com inclinação ([data-inclinacao]) só ganham opacidade: o transform é do CSS. */
function moveis(blocos: HTMLElement[]) { return blocos.filter(bloco => !bloco.hasAttribute('data-inclinacao')) }
function estaticos(blocos: HTMLElement[]) { return blocos.filter(bloco => bloco.hasAttribute('data-inclinacao')) }

function adicionarBlocos(linha: gsap.core.Timeline, blocos: HTMLElement[], em: number) {
  if (!blocos.length) return
  const cada = intervaloCascata(blocos.length)
  const ordem = new Map(blocos.map((bloco, indice) => [bloco, indice * cada]))
  const deslizantes = moveis(blocos)
  const esmaecidos = estaticos(blocos)
  for (const bloco of deslizantes) linha.from(bloco, { autoAlpha: 0, y: 18, duration: .55, clearProps: LIMPAR }, em + ordem.get(bloco)!)
  for (const bloco of esmaecidos) linha.from(bloco, { autoAlpha: 0, duration: .5, clearProps: LIMPAR }, em + ordem.get(bloco)!)
  const internos = alvosInternos(blocos)
  if (internos.length) {
    linha.from(internos, { autoAlpha: 0, y: 8, duration: .42, stagger: intervaloCascata(internos.length, .035, .3), clearProps: LIMPAR }, em + .12)
  }
}

/**
 * Título que sobe palavra por palavra por trás de uma máscara. Nunca letra por letra: cada letra
 * vira um bloco solto, a fonte perde o kerning e o título "pula" de forma quando a animação acaba.
 */
function dividirTitulo(linha: gsap.core.Timeline, titulo: Element, em: number) {
  const divisao = SplitText.create(titulo, { type: 'words', mask: 'words' })
  linha.from(divisao.words, {
    yPercent: 115,
    duration: .62,
    ease: SUAVIZACAO_TEXTO,
    stagger: intervaloCascata(divisao.words.length, .045, .25),
    // O Vue volta a ser dono do texto (o título pode mudar depois).
    onComplete: () => divisao.revert(),
  }, em)
}

export interface OpcoesEntrada {
  /** Segundos antes de começar (ex.: esperar o menu do celular sair da frente). */
  atraso?: number
  /** Troca de página: os blocos entram logo junto com o título, sem a área ficar vazia. */
  rapida?: boolean
}

/**
 * Entrada da página atual dentro de `root` (o <main> do layout). Com `animate: false` nada do que
 * já está na tela some nem reaparece: a página surge pronta, e só o que está abaixo da dobra entra
 * ao rolar.
 */
export function entrarPagina(raiz: HTMLElement | null, animar = true, { atraso = 0, rapida = false }: OpcoesEntrada = {}) {
  pagina?.revert()
  pagina = undefined
  desconectar()
  if (!raiz) return
  // Restos da saída da página anterior (ex.: o aviso de erro do layout, que continua na tela).
  const filhos = Array.from(raiz.children)
  gsap.killTweensOf(filhos)
  gsap.set(filhos, { clearProps: LIMPAR })
  if (!preparar()) return

  pagina = gsap.context(() => {
    const { visiveis, abaixo } = separarDobra(coletarBlocos(raiz), bloco => bloco.getBoundingClientRect(), window.innerHeight)
    if (animar) {
      const linha = gsap.timeline({ defaults: { ease: SUAVIZACAO_BLOCO }, delay: atraso })
      const cabecalho = raiz.querySelector('.pagina-cabecalho')
      const sobretitulo = cabecalho?.querySelector('.pagina-sobretitulo')
      const titulo = cabecalho?.querySelector('h1')
      if (sobretitulo) linha.from(sobretitulo, { autoAlpha: 0, x: -8, duration: .45, clearProps: LIMPAR }, 0)
      if (titulo) dividirTitulo(linha, titulo, .04)
      const descricao = cabecalho?.querySelectorAll(':scope > div > p:not(.pagina-sobretitulo)')
      if (descricao?.length) linha.from(descricao, { autoAlpha: 0, y: 8, duration: .45, clearProps: LIMPAR }, .16)
      // Ações do cabeçalho (ex.: "Planilha de origem") só aparecem: deslocar um botão não diz nada.
      const acoes = cabecalho?.querySelectorAll('.pagina-acoes > *')
      if (acoes?.length) linha.from(acoes, { autoAlpha: 0, duration: .45, stagger: .05, clearProps: LIMPAR }, .2)
      adicionarBlocos(linha, visiveis, rapida ? .06 : .2)
    }
    // Painéis longos de texto (metodologia): as seções que ficam fora da tela entram ao rolar.
    const secoes = separarDobra(visiveis.flatMap(bloco => Array.from(bloco.querySelectorAll<HTMLElement>(':scope > section'))), secao => secao.getBoundingClientRect(), window.innerHeight)
    revelarAoRolar(raiz, [...abaixo, ...secoes.abaixo])
  }, raiz)
}

/** Blocos abaixo da dobra: escondidos agora, entram quando chegam na tela. */
function revelarAoRolar(raiz: HTMLElement, blocos: HTMLElement[]) {
  if (!blocos.length) return
  gsap.set(moveis(blocos), { autoAlpha: 0, y: 24 })
  gsap.set(estaticos(blocos), { autoAlpha: 0 })
  const revelar = (lote: Element[]) => {
    const elementos = lote as HTMLElement[]
    gsap.to(elementos, { autoAlpha: 1, y: 0, duration: .6, ease: SUAVIZACAO_BLOCO, stagger: .08, overwrite: true, clearProps: LIMPAR })
    const internos = alvosInternos(elementos)
    if (internos.length) gsap.from(internos, { autoAlpha: 0, y: 8, duration: .42, delay: .12, ease: SUAVIZACAO_BLOCO, stagger: intervaloCascata(internos.length, .035, .3), clearProps: LIMPAR })
  }
  // onLeave/onEnterBack também revelam: um salto de rolagem (âncora) nunca deixa nada escondido.
  ScrollTrigger.batch(blocos, { start: 'top 92%', once: true, onEnter: revelar, onLeave: revelar, onEnterBack: revelar })
  // Dados que chegam depois mudam a altura da página: recalcula as posições.
  let quadro = 0
  const redimensionamento = new ResizeObserver(() => {
    cancelAnimationFrame(quadro)
    quadro = requestAnimationFrame(() => ScrollTrigger.refresh())
  })
  redimensionamento.observe(raiz)
  observadores.push(redimensionamento)
}

/**
 * Conteúdo que chega depois da entrada da página (ex.: Configurações troca o "Carregando…" pelos
 * painéis quando os dados chegam): os blocos de `target` entram em cascata como na entrada, e o
 * que estiver abaixo da dobra entra ao rolar.
 */
export function revelarConteudo(alvo: HTMLElement | null) {
  if (!alvo || !preparar()) return
  const executar = () => {
    const blocos = alvo.matches(CONTEINERES) ? coletarBlocos(alvo) : [alvo]
    const { visiveis, abaixo } = separarDobra(blocos, bloco => bloco.getBoundingClientRect(), window.innerHeight)
    adicionarBlocos(gsap.timeline({ defaults: { ease: SUAVIZACAO_BLOCO } }), visiveis, 0)
    revelarAoRolar(alvo, abaixo)
  }
  // Dentro do contexto da página: a próxima navegação desfaz junto.
  if (pagina) pagina.add(executar)
  else pagina = gsap.context(executar, alvo)
}

/**
 * Leva a tela até `target` (ex.: "Ver resultado" nos testes históricos, chips "Nesta página") numa
 * rolagem suave, com duração proporcional à distância, parando logo abaixo do topo fixo. Com
 * `revelar` o painel entra subindo em seguida. Rolar com o dedo ou a roda interrompe a animação.
 */
export function rolarAteSecao(
  alvo: HTMLElement | null,
  { revelar = true, aoChegar, aoInterromper }: { revelar?: boolean; aoChegar?: () => void; aoInterromper?: () => void } = {},
) {
  if (!alvo) return
  const barraTopo = document.querySelector<HTMLElement>('.barra-topo')?.offsetHeight ?? 0
  const deslocamento = barraTopo + 12
  // Blocos que ainda vão entrar ao rolar estão deslocados para baixo: a conta usa a posição final.
  const pendente = import.meta.client && registrado ? Number(gsap.getProperty(alvo, 'y')) || 0 : 0
  const rolagemMaxima = document.documentElement.scrollHeight - window.innerHeight
  const y = Math.min(rolagemMaxima, Math.max(0, alvo.getBoundingClientRect().top - pendente + window.scrollY - deslocamento))
  preparar()
  const distancia = Math.abs(y - window.scrollY)
  gsap.to(window, {
    // onAutoKill: a própria pessoa rolou no meio do caminho (outro clique que substitui esta
    // rolagem não conta).
    scrollTo: { y, autoKill: true, onAutoKill: aoInterromper },
    duration: gsap.utils.clamp(.55, 1.1, .45 + distancia / 2400),
    ease: 'power3.inOut',
    overwrite: true,
    onComplete: aoChegar,
  })
  if (revelar) gsap.fromTo(alvo, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: .6, delay: .2, ease: SUAVIZACAO_BLOCO, overwrite: true, clearProps: LIMPAR })
}

/**
 * Troca de modo dentro da mesma página (ex.: lista → "Nova estratégia"): o conteúdo atual sai
 * rápido, `change` troca o estado e a página entra de novo como numa navegação (título palavra a
 * palavra, blocos em cascata), já no topo.
 */
export async function trocarVisao(trocar: () => unknown) {
  const raiz = import.meta.client ? document.getElementById('conteudo') : null
  if (raiz && preparar()) {
    pagina?.revert()
    pagina = undefined
    desconectar()
    await gsap.to(raiz.querySelectorAll(':scope > :not(.aviso)'), { autoAlpha: 0, y: -4, duration: .15, ease: 'power1.in', overwrite: true })
  }
  await trocar()
  await nextTick()
  if (import.meta.client && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' })
  entrarPagina(raiz)
}

/**
 * A página atual vai ser trocada: desfaz a coreografia dela, sem esmaecer nada. Esconder a página
 * antiga antes da nova estar pronta deixava a área de conteúdo vazia por alguns quadros (o "piscar"
 * ao trocar de página pelo menu).
 */
export function sairPagina(raiz: HTMLElement | null) {
  if (!raiz || !preparar()) return
  pagina?.revert()
  pagina = undefined
  desconectar()
}

/** Primeiro acesso ao app: barra lateral, topo e rodapé, com a página entrando logo atrás. */
export function entrarMoldura(moldura: HTMLElement | null) {
  if (!moldura || !preparar()) return
  gsap.context(() => {
    const linha = gsap.timeline({ defaults: { ease: SUAVIZACAO_BLOCO, clearProps: LIMPAR } })
    const navegacao = moldura.querySelectorAll('.barra-lateral .barra-lateral-interno > .marca, .barra-lateral .navegacao-grupo-titulo, .barra-lateral .navegacao-item, .barra-lateral .usuario-linha')
    if (navegacao.length) linha.from(navegacao, { autoAlpha: 0, x: -12, duration: .5, stagger: intervaloCascata(navegacao.length, .035, .4) }, 0)
    const topo = moldura.querySelectorAll('.barra-topo > *')
    if (topo.length) linha.from(topo, { autoAlpha: 0, y: -8, duration: .45, stagger: .06 }, .05)
    const rodape = moldura.querySelector('.app-rodape')
    if (rodape) linha.from(rodape, { autoAlpha: 0, duration: .6 }, .5)
  }, moldura)
}

/** Login, convite e erro: cartão, borda holográfica acendendo, título letra a letra e rodapé. */
export function entrarAcesso(tela: HTMLElement | null): (() => void) | undefined {
  if (!tela || !preparar()) {
    liberarCoreografia()
    return
  }
  const contexto = gsap.context(() => {
    const linha = gsap.timeline({ defaults: { ease: SUAVIZACAO_BLOCO, clearProps: LIMPAR } })
    const cartao = tela.querySelector('.acesso-cartao')
    const veu = tela.querySelector('.acesso-veu')
    if (veu) linha.from(veu, { autoAlpha: 0, duration: 1 }, 0)
    if (cartao) linha.from(cartao, { autoAlpha: 0, y: 26, scale: .97, filter: 'blur(8px)', duration: .85, ease: SUAVIZACAO_TEXTO }, .05)
    const borda = tela.querySelector('.acesso-borda')
    if (borda) linha.from(borda, { autoAlpha: 0, duration: .9, ease: 'power2.inOut' }, .45)
    const marca = tela.querySelector('.acesso-cartao > .marca')
    if (marca) linha.from(marca, { autoAlpha: 0, y: 8, duration: .5 }, .25)
    const sobretitulo = tela.querySelector('.acesso-sobretitulo')
    if (sobretitulo) linha.from(sobretitulo, { autoAlpha: 0, x: -8, duration: .45 }, .32)
    const titulo = tela.querySelector('.acesso-cartao h1')
    if (titulo) dividirTitulo(linha, titulo, .36)
    const restante = tela.querySelectorAll('.acesso-descricao, .acesso-acoes > *')
    if (restante.length) linha.from(restante, { autoAlpha: 0, y: 10, duration: .5, stagger: .07 }, .55)
    const rodape = tela.querySelectorAll('.acesso-rodape > *')
    if (rodape.length) linha.from(rodape, { autoAlpha: 0, y: 6, duration: .45, stagger: .04 }, .75)
  }, tela)
  liberarCoreografia()
  return () => contexto.revert()
}

export interface SaidaAcesso { pronto: Promise<void>; desfazer: () => void }

/**
 * "Ignição" ao continuar com o Google: o botão afunda, o tecido solta uma onda de choque a partir
 * do cartão, o conteúdo do cartão sobe e se desfaz, a borda acende e o tecido se fecha numa íris em
 * volta do botão. `pronto` resolve quando dá para sair da página (nunca depois de ~1,4 s, mesmo com a
 * aba oculta); `desfazer` devolve a tela ao normal (voltar do Google pelo histórico).
 */
export function sairAcesso(botao: HTMLElement | null): SaidaAcesso {
  if (!botao || !preparar()) return { pronto: Promise.resolve(), desfazer: () => {} }
  const tela = botao.closest<HTMLElement>('.acesso-tela')
  const caixa = botao.getBoundingClientRect()
  const x = caixa.left + caixa.width / 2
  const y = caixa.top + caixa.height / 2
  window.dispatchEvent(new CustomEvent(EVENTO_CHOQUE, { detail: { x, y } }))

  let terminar!: () => void
  const pronto = new Promise<void>(resolver => { terminar = resolver })
  const temporizador = window.setTimeout(() => terminar(), 1400)
  const contexto = gsap.context(() => {
    const linha = gsap.timeline({ defaults: { ease: SUAVIZACAO_BLOCO }, onComplete: () => terminar() })
    linha.to(botao, { scale: .955, duration: .09, ease: 'power2.out' }, 0)
      .to(botao, { scale: 1, duration: .7, ease: 'elastic.out(1, .4)' }, .09)
    if (!tela) return
    const cartao = tela.querySelector('.acesso-cartao')
    if (cartao) {
      linha.to(cartao, { scale: 1.025, duration: .8, ease: SUAVIZACAO_TEXTO }, .08)
      // O vidro se desfaz junto com a íris: no fim sobra só o botão.
      linha.to(cartao, { '--vidro': 0, duration: .5, ease: 'power2.in' }, .45)
    }
    const conteudo = tela.querySelectorAll('.acesso-cartao > .marca, .acesso-cabecalho > *')
    if (conteudo.length) linha.to(conteudo, { autoAlpha: 0, y: -14, filter: 'blur(6px)', duration: .42, ease: 'power2.in', stagger: .05 }, .12)
    const outros = Array.from(tela.querySelectorAll<HTMLElement>('.acesso-acoes > *')).filter(item => item !== botao && !item.contains(botao))
    if (outros.length) linha.to(outros, { autoAlpha: 0, duration: .3 }, .15)
    const borda = tela.querySelector('.acesso-borda')
    if (borda) linha.to(borda, { filter: 'brightness(2.4) saturate(1.4)', duration: .25, ease: 'power2.out' }, .12).to(borda, { autoAlpha: 0, duration: .35 }, .6)
    const rodape = tela.querySelectorAll('.acesso-rodape > *')
    if (rodape.length) linha.to(rodape, { autoAlpha: 0, y: 6, duration: .3, stagger: .03 }, .3)
    // Íris: o tecido e o véu se fecham num círculo até o botão, que fica sozinho no escuro.
    const fundo = tela.querySelectorAll('.tecido-candles-hospedeiro, .acesso-veu')
    if (fundo.length) {
      const raio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      linha.fromTo(fundo,
        { clipPath: `circle(${raio.toFixed(0)}px at ${x.toFixed(0)}px ${y.toFixed(0)}px)` },
        { clipPath: `circle(0px at ${x.toFixed(0)}px ${y.toFixed(0)}px)`, duration: .55, ease: 'power3.in' }, .4)
    }
  }, tela ?? botao)
  return {
    pronto: pronto.then(() => window.clearTimeout(temporizador)),
    desfazer: () => { window.clearTimeout(temporizador); contexto.revert() },
  }
}
