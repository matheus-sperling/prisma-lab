// Regras puras do fundo de candles: intensidade por tela, deslizamento da luz e da intensidade,
// e redução de resolução em máquinas lentas. Portado do tecido holográfico do slides-prova.

export type ModoTecido = 'acesso' | 'app'

// Telas de acesso mostram o tecido inteiro; atrás dos painéis do app ele fica contido.
export const MODO: Record<ModoTecido, number> = { acesso: 0.8, app: 0.35 }

export function intensidadePara(modo: ModoTecido): number {
  return MODO[modo] ?? MODO.app
}

// Só a tela de acesso tem o "holofote" que segue o mouse; no app a luz fica difusa e orbita
// sozinha, para não aparecer como um borrão através dos painéis.
export function temHolofote(modo: ModoTecido): boolean {
  return modo === 'acesso'
}

// Aproximação exponencial: independe da taxa de quadros e nunca passa do alvo.
export function aproximar(atual: number, alvo: number, dt: number, tau: number): number {
  if (!(tau > 0) || !(dt > 0)) return dt > 0 ? alvo : atual
  return alvo + (atual - alvo) * Math.exp(-dt / tau)
}

export interface Ponto { x: number; y: number }

// Onde a luz descansa sem mouse: uma elipse lenta na metade de cima, para o brilho continuar
// varrendo as dobras. Coordenadas 0..1, y para baixo.
export function orbitarLuz(segundos: number): Ponto {
  const t = segundos * 0.11
  return {
    x: 0.5 + 0.34 * Math.cos(t) + 0.06 * Math.cos(t * 2.3 + 1.2),
    y: 0.36 + 0.2 * Math.sin(t * 0.8) + 0.05 * Math.sin(t * 1.7 + 0.4),
  }
}

export interface NivelQualidade { escala: number; maximoPixels: number; intervalo: number }

// Resolução cheia primeiro; máquinas mais lentas descem a partir daí.
export const QUALIDADE: readonly NivelQualidade[] = [
  { escala: 1, maximoPixels: 2.4e6, intervalo: 0 },
  { escala: 0.75, maximoPixels: 1.6e6, intervalo: 0 },
  { escala: 0.6, maximoPixels: 1.6e6, intervalo: 0 },
  { escala: 0.5, maximoPixels: 1.6e6, intervalo: 0 },
  { escala: 0.5, maximoPixels: 1.6e6, intervalo: 1000 / 30 },
]

// Cada janela de quadros é julgada uma vez: janelas lentas descem um nível. O nível nunca volta a
// subir na sessão, para a imagem não pulsar entre tamanhos.
export function proximaQualidade(nivel: number, mediaQuadroMs: number, lentoMs = 24): number {
  if (!(mediaQuadroMs > lentoMs)) return nivel
  return Math.min(nivel + 1, QUALIDADE.length - 1)
}

// Tamanho do buffer de desenho: uma fração dos pixels CSS, nunca acima de `maximoPixels`.
export function tamanhoBuffer(largura: number, altura: number, densidadePixels: number, escala: number, maximoPixels = 1.6e6) {
  const razao = Math.min(densidadePixels || 1, 1.5) * escala
  let l = Math.max(1, Math.round(largura * razao))
  let a = Math.max(1, Math.round(altura * razao))
  const excesso = (l * a) / maximoPixels
  if (excesso > 1) {
    const k = 1 / Math.sqrt(excesso)
    l = Math.max(1, Math.round(l * k))
    a = Math.max(1, Math.round(a * k))
  }
  return { largura: l, altura: a }
}

// Pixels CSS (y para baixo) para o espaço do shader: centrado, y para cima, uma unidade = altura da tela.
export function paraEspacoTecido(x: number, y: number, largura: number, altura: number): Ponto {
  return { x: (x - largura / 2) / altura, y: (altura / 2 - y) / altura }
}

// Presença da mira de gráfico: surge rápido com o mouse na janela e some devagar quando ele sai.
export function brilhoCursor(anterior: number, presente: boolean, dt: number): number {
  return aproximar(anterior, presente ? 1 : 0, dt, presente ? 0.25 : 0.6)
}

// Evento que a tela de acesso dispara ao continuar com o Google: detail = { x, y } em pixels CSS.
export const EVENTO_CHOQUE = 'tecido-candles:choque'
export const SEGUNDOS_CHOQUE = 1.2

// Força da onda de choque (0..1) pela idade em segundos: sobe em 80 ms e cai até zero em 1,2 s.
export function nivelChoque(idade: number): number {
  if (!(idade >= 0) || idade >= SEGUNDOS_CHOQUE) return 0
  const queda = 1 - idade / SEGUNDOS_CHOQUE
  return Math.min(idade / 0.08, 1) * queda * queda
}

// Ondas do cartão: cada uma tem a própria idade e corre até sumir sozinha. Entrar de novo no cartão
// soma uma onda nova em vez de reiniciar a que está correndo (zerar a idade fazia o anel sumir no
// meio do caminho e outro nascer na borda). Entradas muito seguidas ou sem vaga livre não criam
// onda, para passar o mouse pela borda não encher o pano de anéis. A onda de choque (`forcar`)
// sempre entra; sem vaga, ocupa a da onda mais velha, que já está quase apagada.
export const SEGUNDOS_ONDA = 3
export const VAGAS_ONDA = 4
export const INTERVALO_ONDA = 0.5

export function ondasVazias(): number[] {
  return Array.from({ length: VAGAS_ONDA }, () => -Infinity)
}

/** Grava o início da onda numa vaga e devolve o índice dela, ou -1 se nenhuma onda nasceu. */
export function adicionarOnda(inicios: number[], tempo: number, forcar = false): number {
  let livre = -1
  let maisVelha = 0
  let maisNova = -Infinity
  for (let i = 0; i < inicios.length; i++) {
    const inicio = inicios[i]!
    if (tempo - inicio < SEGUNDOS_ONDA) maisNova = Math.max(maisNova, inicio)
    else if (livre < 0) livre = i
    if (inicio < inicios[maisVelha]!) maisVelha = i
  }
  if (!forcar && (livre < 0 || tempo - maisNova < INTERVALO_ONDA)) return -1
  const vaga = livre >= 0 ? livre : maisVelha
  inicios[vaga] = tempo
  return vaga
}

/** Idade de cada onda em segundos, como o shader espera (<0: vaga livre). */
export function idadesOndas(inicios: number[], tempo: number): number[] {
  return inicios.map(inicio => (tempo - inicio < SEGUNDOS_ONDA ? tempo - inicio : -1))
}

// Telas de acesso começam pretas e ganham cor na primeira passada do mouse pelo cartão. O shader
// recebe a idade da revelação em segundos (<0: ainda preto). Fora delas (ou com "reduzir
// movimento", sem onda nenhuma) o fundo já nasce revelado.
export const REVELADO = 1e3
export function idadeRevelacao(escuro: boolean, inicioRevelacao: number | null, tempo: number): number {
  if (!escuro) return REVELADO
  return inicioRevelacao === null ? -1 : tempo - inicioRevelacao
}

/** Retângulo na tela. Os campos seguem o DOMRect para aceitar getBoundingClientRect() direto. */
export interface Caixa { left: number; top: number; width: number; height: number }

// Um elemento da página no espaço do shader: centro e meia-largura/meia-altura.
export function caixaParaTecido(caixa: Caixa, largura: number, altura: number) {
  const centro = paraEspacoTecido(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2, largura, altura)
  return { x: centro.x, y: centro.y, meiaLargura: caixa.width / 2 / altura, meiaAltura: caixa.height / 2 / altura }
}

export function estaDentro(caixa: Caixa, x: number, y: number): boolean {
  return x >= caixa.left && x <= caixa.left + caixa.width && y >= caixa.top && y <= caixa.top + caixa.height
}

// Para onde o cartão inclina: -1..1 em cada eixo, a partir do centro, na direção do cursor.
export function inclinarPara(caixa: Caixa, x: number, y: number): Ponto {
  const limitar = (v: number) => Math.max(-1, Math.min(1, v))
  return {
    x: limitar((x - (caixa.left + caixa.width / 2)) / (caixa.width / 2)),
    y: limitar((y - (caixa.top + caixa.height / 2)) / (caixa.height / 2)),
  }
}
