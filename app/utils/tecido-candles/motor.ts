// Tecido holográfico com gráficos de candles atrás do app, em WebGL2 puro (sem three.js).
// O mouse move a luz e acende uma mira de gráfico; sem mouse, a luz orbita sozinha. Pausa com a aba oculta,
// baixa a resolução em máquinas lentas e, sem WebGL2, sai de cena e deixa o fundo sólido do body.
// Um elemento acompanhado (`acompanhar`) vira um objeto sobre o pano: projeta sombra, afunda as dobras
// em volta e, com o mouse em cima, sobe, inclina e espalha uma onda pelo tecido.
import { QUALIDADE, EVENTO_CHOQUE, SEGUNDOS_CHOQUE, adicionarOnda, caixaParaTecido, tamanhoBuffer, ondasVazias, temHolofote, intensidadePara, estaDentro, proximaQualidade, orbitarLuz, brilhoCursor, idadeRevelacao, idadesOndas, aproximar, nivelChoque, inclinarPara, paraEspacoTecido } from './modelo'
import type { ModoTecido, Ponto } from './modelo'
import { FRAGMENTO, UNIFORMES, VERTICE } from './shader'

const TAU_LUZ = 0.45
const TAU_INTENSIDADE = 0.6
const JANELA_MS = 2000
const TAU_PAIRAR = 0.22
const TAU_INCLINACAO = 0.18
const TAU_PRESENCA = 0.5
const TAU_LUZ_CHOQUE = 0.16
const SEGUNDOS_REVELACAO_AUTOMATICA = 1.2 // telas de toque (sem hover) ganham cor sozinhas logo depois de abrir

type Uniforme = typeof UNIFORMES[number]
type Ouvinte = [EventTarget, string, EventListener, AddEventListenerOptions?]

export class TecidoCandles {
  readonly canvas: HTMLCanvasElement
  ativo = true
  private reduzido: boolean
  private gl: WebGL2RenderingContext | null = null
  private programa: WebGLProgram | null = null
  private vao: WebGLVertexArrayObject | null = null
  private uniformes = {} as Record<Uniforme, WebGLUniformLocation | null>
  private ouvintes: Ouvinte[] = []
  private quadro = 0
  private perdido = false
  private descartado = false
  private nivel = 0
  private janelaQuadros = { inicio: 0, quadros: 0, total: 0 }
  private intensidade: number
  private alvo: number
  private tempo = 7
  private ultimo = 0
  private ultimoDesenho = 0
  // Tamanho do canvas em pixels CSS. Não é innerWidth: com barra de rolagem o fundo fixo é mais
  // estreito que a janela, e a mira do mouse e o cartão sairiam deslocados.
  private larguraCss = 0
  private alturaCss = 0
  private observador: ResizeObserver | null = null
  private mouse: Ponto | null = null
  private luz: Ponto = orbitarLuz(7)
  private ponteiro: Ponto | null = null
  private cursor: Ponto = { x: 0, y: 0 }
  private brilho = 0
  private foco: HTMLElement | null = null
  private cartao = { x: 0, y: 0, meiaLargura: 0, meiaAltura: 0 }
  private presenca = 0
  private pairando = 0
  private inclinacao: Ponto = { x: 0, y: 0 }
  private dentro = false
  private ondas = ondasVazias()
  private anelChoque = -1
  private inicioChoque = -Infinity
  private inicioRevelacao: number | null = null
  private readonly nascidoEm: number
  private readonly semPairar: boolean
  private alvoChoque: Ponto = { x: 0.5, y: 0.5 }
  private variaveisCartao = ''
  private holofote: boolean

  constructor({ modo = 'app', reduzido = false }: { modo?: ModoTecido; reduzido?: boolean } = {}) {
    this.reduzido = reduzido
    this.intensidade = this.alvo = intensidadePara(modo)
    this.holofote = temHolofote(modo)
    this.nascidoEm = this.tempo
    this.semPairar = window.matchMedia('(hover: none)').matches
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'tecido-candles'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.dataset.modo = modo
    try {
      this.construir()
    }
    catch (erro) {
      console.warn('Fundo animado desativado:', erro)
      this.ativo = false
      return
    }
    this.ouvintes = [
      [window, 'pointermove', e => this.mover(e as PointerEvent), { passive: true, capture: true }],
      [document, 'pointerout', (e) => { if (!(e as PointerEvent).relatedTarget) this.mouse = this.ponteiro = null }, { passive: true }],
      [window, 'blur', () => { this.mouse = this.ponteiro = null }],
      [window, 'resize', () => this.redimensionar()],
      [window, EVENTO_CHOQUE, e => this.choque((e as CustomEvent<Ponto>).detail)],
      [document, 'visibilitychange', () => { if (document.hidden) this.parar(); else this.solicitar() }],
      [this.canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.perdido = true; this.parar(); this.canvas.hidden = true }],
      [this.canvas, 'webglcontextrestored', () => {
        try { this.construir(); this.perdido = false; this.canvas.hidden = false; this.redimensionar() }
        catch { /* continua sem fundo animado */ }
      }],
    ]
    for (const [alvo, tipo, tratador, opcoes] of this.ouvintes) alvo.addEventListener(tipo, tratador, opcoes)
  }

  private construir() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
    if (!gl) throw new Error('WebGL2 indisponível')
    const compilar = (tipo: number, fonte: string) => {
      const s = gl.createShader(tipo)!
      gl.shaderSource(s, fonte)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const programa = gl.createProgram()!
    gl.attachShader(programa, compilar(gl.VERTEX_SHADER, VERTICE))
    gl.attachShader(programa, compilar(gl.FRAGMENT_SHADER, FRAGMENTO))
    gl.linkProgram(programa)
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(programa) ?? 'programa')
    this.programa = programa
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const posicao = gl.getAttribLocation(programa, 'aPosicao')
    gl.enableVertexAttribArray(posicao)
    gl.vertexAttribPointer(posicao, 2, gl.FLOAT, false, 0, 0)
    this.uniformes = Object.fromEntries(UNIFORMES.map(nome => [nome, gl.getUniformLocation(programa, nome)])) as Record<Uniforme, WebGLUniformLocation | null>
    gl.bindVertexArray(null)
  }

  private mover(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    this.mouse = { x: e.clientX / this.larguraVista, y: e.clientY / this.alturaVista }
    this.ponteiro = { x: e.clientX, y: e.clientY }
  }

  // Primeiro filho do contêiner, abaixo de todas as outras camadas.
  anexar(pai: HTMLElement) {
    if (!this.ativo) return this
    pai.prepend(this.canvas)
    // A barra de rolagem aparece e some sem disparar `resize` na janela.
    if (typeof ResizeObserver !== 'undefined') {
      this.observador?.disconnect()
      this.observador = new ResizeObserver(() => this.redimensionar())
      this.observador.observe(this.canvas)
    }
    this.redimensionar()
    return this
  }

  // O elemento que fica "sobre" o tecido (ex.: o cartão de login). Recebe as variáveis CSS
  // --tecido-luz-x/y (posição da luz nele), --tecido-luz-angulo (direção da luz a partir do centro), --tecido-pairando (0..1) e --tecido-inclinacao-x/y (-1..1).
  acompanhar(elemento: HTMLElement | null) {
    if (this.foco && this.foco !== elemento) this.limparVarsCartao(this.foco)
    this.foco = elemento
    this.presenca = elemento && this.reduzido ? 1 : this.presenca
    this.sincronizarCartao(0)
    this.desenhar()
  }

  private limparVarsCartao(elemento: HTMLElement) {
    for (const nome of ['--tecido-luz-x', '--tecido-luz-y', '--tecido-luz-angulo', '--tecido-pairando', '--tecido-inclinacao-x', '--tecido-inclinacao-y']) elemento.style.removeProperty(nome)
    this.variaveisCartao = ''
  }

  private sincronizarCartao(dt: number) {
    const elemento = this.foco?.isConnected ? this.foco : null
    this.presenca = dt > 0 ? aproximar(this.presenca, elemento ? 1 : 0, dt, TAU_PRESENCA) : elemento ? Math.max(this.presenca, this.reduzido ? 1 : 0) : 0
    if (!elemento) { this.pairando = 0; return }
    const caixa = elemento.getBoundingClientRect()
    if (!caixa.width || !caixa.height) return
    this.cartao = caixaParaTecido(caixa, this.larguraVista, this.alturaVista)
    const ponteiro = this.ponteiro
    const dentro = !!ponteiro && estaDentro(caixa, ponteiro.x, ponteiro.y)
    if (dentro && !this.dentro) this.iniciarOnda()
    else if (this.inicioRevelacao === null && this.semPairar && this.tempo - this.nascidoEm > SEGUNDOS_REVELACAO_AUTOMATICA) this.iniciarOnda()
    this.dentro = dentro
    const mira = dentro && ponteiro ? inclinarPara(caixa, ponteiro.x, ponteiro.y) : { x: 0, y: 0 }
    if (dt > 0) {
      this.pairando = aproximar(this.pairando, dentro ? 1 : 0, dt, TAU_PAIRAR)
      this.inclinacao = { x: aproximar(this.inclinacao.x, mira.x, dt, TAU_INCLINACAO), y: aproximar(this.inclinacao.y, mira.y, dt, TAU_INCLINACAO) }
    }
    // A mesma luz do tecido, nas coordenadas do cartão: o vidro e a borda refletem o pano.
    const luzX = ((this.luz.x * this.larguraVista - caixa.left) / caixa.width) * 100
    const luzY = ((this.luz.y * this.alturaVista - caixa.top) / caixa.height) * 100
    // Direção da luz vista do centro do cartão, no referencial do conic-gradient (0° = cima, horário).
    const angulo = Math.atan2(this.luz.x * this.larguraVista - (caixa.left + caixa.width / 2), -(this.luz.y * this.alturaVista - (caixa.top + caixa.height / 2))) * 180 / Math.PI
    const variaveis = `${luzX.toFixed(1)}|${luzY.toFixed(1)}|${angulo.toFixed(1)}|${this.pairando.toFixed(3)}|${this.inclinacao.x.toFixed(3)}|${this.inclinacao.y.toFixed(3)}`
    if (variaveis === this.variaveisCartao) return
    this.variaveisCartao = variaveis
    const estilo = elemento.style
    estilo.setProperty('--tecido-luz-x', `${luzX.toFixed(1)}%`)
    estilo.setProperty('--tecido-luz-y', `${luzY.toFixed(1)}%`)
    estilo.setProperty('--tecido-luz-angulo', `${angulo.toFixed(1)}deg`)
    estilo.setProperty('--tecido-pairando', this.pairando.toFixed(3))
    estilo.setProperty('--tecido-inclinacao-x', this.inclinacao.x.toFixed(3))
    estilo.setProperty('--tecido-inclinacao-y', this.inclinacao.y.toFixed(3))
  }

  // Onda que sai do cartão, somada às que ainda correm; a primeira também revela a cor da tela.
  private iniciarOnda(forcar = false) {
    const vaga = adicionarOnda(this.ondas, this.tempo, forcar)
    if (this.inicioRevelacao === null) this.inicioRevelacao = this.tempo
    return vaga
  }

  // Onda de choque (Continuar com Google): sai do cartão uma onda mais forte, o pano dá um
  // clarão e a luz corre até o ponto clicado (pixels CSS).
  choque(ponto: Ponto) {
    if (!this.ativo || this.reduzido || !ponto) return
    this.anelChoque = this.iniciarOnda(true)
    this.inicioChoque = this.tempo
    this.alvoChoque = { x: ponto.x / this.larguraVista, y: ponto.y / this.alturaVista }
    this.solicitar()
  }

  get estado() {
    if (!this.ativo || this.perdido) return 'desligado'
    if (this.reduzido) return 'estatico'
    return document.hidden ? 'pausado' : 'rodando'
  }

  definirModo(modo: ModoTecido, { imediato = false } = {}) {
    if (!this.ativo) return
    this.alvo = intensidadePara(modo)
    this.holofote = temHolofote(modo)
    this.canvas.dataset.modo = modo
    if (imediato || this.reduzido) this.intensidade = this.alvo
    if (this.reduzido) this.desenhar()
  }

  definirReduzido(reduzido: boolean) {
    if (!this.ativo || reduzido === this.reduzido) return
    this.reduzido = reduzido
    if (reduzido) { this.parar(); this.intensidade = this.alvo; this.desenhar() }
    else this.solicitar()
    this.canvas.dataset.estado = this.estado
  }

  private redimensionar() {
    if (!this.ativo || this.perdido) return
    const largura = this.canvas.clientWidth || innerWidth
    const altura = this.canvas.clientHeight || innerHeight
    if (!largura || !altura) return
    const qualidade = QUALIDADE[this.nivel]!
    const tamanho = tamanhoBuffer(largura, altura, devicePixelRatio, qualidade.escala, qualidade.maximoPixels)
    if (this.canvas.width !== tamanho.largura || this.canvas.height !== tamanho.altura) {
      this.canvas.width = tamanho.largura
      this.canvas.height = tamanho.altura
    }
    this.larguraCss = largura
    this.alturaCss = altura
    this.sincronizarCartao(0)
    this.canvas.dataset.qualidade = String(this.nivel)
    this.canvas.dataset.estado = this.estado
    // Um canvas redimensionado é limpo: pinta de novo na hora, mesmo pausado.
    this.desenhar()
    this.solicitar()
  }

  private get larguraVista() { return this.larguraCss || innerWidth }
  private get alturaVista() { return this.alturaCss || innerHeight }

  private solicitar() {
    if (!this.ativo || this.reduzido || this.quadro || this.perdido || this.descartado || document.hidden) return
    this.ultimo = 0
    this.canvas.dataset.estado = this.estado
    this.quadro = requestAnimationFrame(this.passo)
  }

  private parar() {
    if (this.quadro) cancelAnimationFrame(this.quadro)
    this.quadro = 0
    this.canvas.dataset.estado = this.estado
  }

  private passo = (agora: number) => {
    this.quadro = 0
    const decorrido = this.ultimo ? agora - this.ultimo : 0
    this.ultimo = agora
    this.medir(agora, decorrido)
    const dt = Math.min(decorrido / 1000, 1 / 20)
    this.tempo += dt
    const emChoque = this.tempo - this.inicioChoque < SEGUNDOS_CHOQUE
    const mira = emChoque ? this.alvoChoque : (this.holofote && this.mouse) || orbitarLuz(this.tempo)
    const tauLuz = emChoque ? TAU_LUZ_CHOQUE : TAU_LUZ
    this.luz = { x: aproximar(this.luz.x, mira.x, dt, tauLuz), y: aproximar(this.luz.y, mira.y, dt, tauLuz) }
    this.intensidade = aproximar(this.intensidade, this.alvo, dt, TAU_INTENSIDADE)
    this.brilho = brilhoCursor(this.brilho, !!this.ponteiro, dt)
    if (this.ponteiro) this.cursor = paraEspacoTecido(this.ponteiro.x, this.ponteiro.y, this.larguraVista, this.alturaVista)
    this.sincronizarCartao(dt)
    const intervalo = QUALIDADE[this.nivel]!.intervalo
    if (!intervalo || agora - this.ultimoDesenho >= intervalo - 2) { this.ultimoDesenho = agora; this.desenhar() }
    this.quadro = requestAnimationFrame(this.passo)
  }

  // Ritmo de quadros em janelas de dois segundos; pausas longas (aba oculta, travadas) ficam de fora.
  private medir(agora: number, decorrido: number) {
    const janela = this.janelaQuadros
    if (!decorrido || decorrido > 250) { janela.inicio = agora; janela.quadros = 0; janela.total = 0; return }
    janela.quadros++
    janela.total += decorrido
    if (agora - janela.inicio < JANELA_MS) return
    const nivel = proximaQualidade(this.nivel, janela.total / janela.quadros)
    janela.inicio = agora; janela.quadros = 0; janela.total = 0
    if (nivel !== this.nivel) { this.nivel = nivel; this.redimensionar() }
  }

  private desenhar() {
    const gl = this.gl
    if (!gl || this.perdido || this.descartado) return
    const u = this.uniformes
    gl.useProgram(this.programa)
    gl.bindVertexArray(this.vao)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.uniform2f(u.uResolucao, this.canvas.width, this.canvas.height)
    gl.uniform1f(u.uAlturaCss, this.alturaCss || innerHeight)
    gl.uniform1f(u.uTempo, this.tempo)
    gl.uniform2f(u.uLuz, this.luz.x, this.luz.y)
    gl.uniform3f(u.uCursor, this.cursor.x, this.cursor.y, this.reduzido ? 0 : this.brilho)
    const choque = nivelChoque(this.tempo - this.inicioChoque)
    gl.uniform1f(u.uIntensidade, this.intensidade + 0.45 * choque)
    gl.uniform1f(u.uChoque, choque)
    gl.uniform1f(u.uHolofote, this.holofote ? 1 : 0)
    gl.uniform4f(u.uCartao, this.cartao.x, this.cartao.y, this.cartao.meiaLargura, this.cartao.meiaAltura)
    gl.uniform2f(u.uEstadoCartao, this.presenca, this.pairando)
    gl.uniform4fv(u.uOndas, idadesOndas(this.ondas, this.tempo))
    gl.uniform1f(u.uAnelChoque, this.anelChoque)
    gl.uniform1f(u.uRevelacao, idadeRevelacao(this.holofote && !this.reduzido, this.inicioRevelacao, this.tempo))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindVertexArray(null)
    // Primeiro quadro pronto: o CSS faz o canvas surgir sem piscar vazio.
    if (!this.canvas.dataset.pronto) this.canvas.dataset.pronto = 'true'
  }

  descartar() {
    this.descartado = true
    this.parar()
    for (const [alvo, tipo, tratador, opcoes] of this.ouvintes) alvo.removeEventListener(tipo, tratador, opcoes)
    this.ouvintes = []
    this.observador?.disconnect()
    this.observador = null
    if (this.foco) this.limparVarsCartao(this.foco)
    this.foco = null
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
