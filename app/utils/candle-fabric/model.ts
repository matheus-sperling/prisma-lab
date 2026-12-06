// Regras puras do fundo de candles: intensidade por tela, deslizamento da luz e da intensidade,
// e redução de resolução em máquinas lentas. Portado do tecido holográfico do slides-prova.

export type FabricMode = 'access' | 'app'

// Telas de acesso mostram o tecido inteiro; atrás dos painéis do app ele fica contido.
export const MODE_INTENSITY: Record<FabricMode, number> = { access: 0.8, app: 0.35 }

export function getIntensity(mode: FabricMode): number {
  return MODE_INTENSITY[mode] ?? MODE_INTENSITY.app
}

// Só a tela de acesso tem o "holofote" que segue o mouse; no app a luz fica difusa e orbita
// sozinha, para não aparecer como um borrão através dos painéis.
export function hasSpotlight(mode: FabricMode): boolean {
  return mode === 'access'
}

// Aproximação exponencial: independe da taxa de quadros e nunca passa do alvo.
export function approach(current: number, target: number, dt: number, tau: number): number {
  if (!(tau > 0) || !(dt > 0)) return dt > 0 ? target : current
  return target + (current - target) * Math.exp(-dt / tau)
}

export interface Point { x: number; y: number }

// Onde a luz descansa sem mouse: uma elipse lenta na metade de cima, para o brilho continuar
// varrendo as dobras. Coordenadas 0..1, y para baixo.
export function getOrbitingLight(seconds: number): Point {
  const t = seconds * 0.11
  return {
    x: 0.5 + 0.34 * Math.cos(t) + 0.06 * Math.cos(t * 2.3 + 1.2),
    y: 0.36 + 0.2 * Math.sin(t * 0.8) + 0.05 * Math.sin(t * 1.7 + 0.4),
  }
}

export interface QualityLevel { scale: number; maxPixels: number; interval: number }

// Resolução cheia primeiro; máquinas mais lentas descem a partir daí.
export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { scale: 1, maxPixels: 2.4e6, interval: 0 },
  { scale: 0.75, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.6, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.5, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.5, maxPixels: 1.6e6, interval: 1000 / 30 },
]

// Cada janela de quadros é julgada uma vez: janelas lentas descem um nível. O nível nunca volta a
// subir na sessão, para a imagem não pulsar entre tamanhos.
export function getNextQualityLevel(level: number, averageFrameMs: number, slowFrameMs = 24): number {
  if (!(averageFrameMs > slowFrameMs)) return level
  return Math.min(level + 1, QUALITY_LEVELS.length - 1)
}

// Tamanho do buffer de desenho: uma fração dos pixels CSS, nunca acima de `maximoPixels`.
export function getBufferSize(width: number, height: number, pixelRatio: number, scale: number, maxPixels = 1.6e6) {
  const ratio = Math.min(pixelRatio || 1, 1.5) * scale
  let l = Math.max(1, Math.round(width * ratio))
  let a = Math.max(1, Math.round(height * ratio))
  const excess = (l * a) / maxPixels
  if (excess > 1) {
    const k = 1 / Math.sqrt(excess)
    l = Math.max(1, Math.round(l * k))
    a = Math.max(1, Math.round(a * k))
  }
  return { width: l, height: a }
}

// Pixels CSS (y para baixo) para o espaço do shader: centrado, y para cima, uma unidade = altura da tela.
export function toFabricSpace(x: number, y: number, width: number, height: number): Point {
  return { x: (x - width / 2) / height, y: (height / 2 - y) / height }
}

// Presença da lente ASCII: surge em fade com o mouse na janela e some devagar quando ele sai.
export function getCursorGlow(previous: number, isPresent: boolean, dt: number): number {
  return approach(previous, isPresent ? 1 : 0, dt, isPresent ? 0.45 : 0.6)
}

// Lente ASCII em volta do cursor: raio e tamanho de cada célula em pixels CSS.
export const LENS_RADIUS_PX = 150
export const LENS_CELL_PX = 9
// Segundos para a lente acender depois que a cor do tecido é revelada: nunca liga de uma vez.
export const LENS_FADE_SECONDS = 0.6
// Velocidade máxima do cursor (alturas de tela por segundo): um salto brusco não rasga a lente.
export const MAX_CURSOR_SPEED = 4

// Velocidade suavizada do cursor no espaço do tecido, para o rastro da lente seguir o movimento.
export function getCursorVelocity(previous: Point, from: Point, to: Point, dt: number, tau = 0.12): Point {
  if (!(dt > 0)) return previous
  let x = (to.x - from.x) / dt
  let y = (to.y - from.y) / dt
  const speed = Math.hypot(x, y)
  if (speed > MAX_CURSOR_SPEED) {
    x *= MAX_CURSOR_SPEED / speed
    y *= MAX_CURSOR_SPEED / speed
  }
  return { x: approach(previous.x, x, dt, tau), y: approach(previous.y, y, dt, tau) }
}

// Evento que a tela de acesso dispara ao continuar com o Google: detail = { x, y } em pixels CSS.
export const SHOCKWAVE_EVENT = 'candle-fabric:shockwave'
export const SHOCKWAVE_SECONDS = 1.2

// Força da onda de choque (0..1) pela idade em segundos: sobe em 80 ms e cai até zero em 1,2 s.
export function getShockwaveLevel(age: number): number {
  if (!(age >= 0) || age >= SHOCKWAVE_SECONDS) return 0
  const falloff = 1 - age / SHOCKWAVE_SECONDS
  return Math.min(age / 0.08, 1) * falloff * falloff
}

// Ondas do cartão: cada uma tem a própria idade e corre até sumir sozinha. Entrar de novo no cartão
// soma uma onda nova em vez de reiniciar a que está correndo (zerar a idade fazia o anel sumir no
// meio do caminho e outro nascer na borda). Entradas muito seguidas ou sem vaga livre não criam
// onda, para passar o mouse pela borda não encher o pano de anéis. A onda de choque (`forcar`)
// sempre entra; sem vaga, ocupa a da onda mais velha, que já está quase apagada.
export const WAVE_SECONDS = 3
export const WAVE_SLOTS = 4
export const WAVE_INTERVAL = 0.5

export function createEmptyWaves(): number[] {
  return Array.from({ length: WAVE_SLOTS }, () => -Infinity)
}

/** Grava o início da onda numa vaga e devolve o índice dela, ou -1 se nenhuma onda nasceu. */
export function addWave(starts: number[], time: number, force = false): number {
  let freeSlot = -1
  let oldestSlot = 0
  let newestStart = -Infinity
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i]!
    if (time - start < WAVE_SECONDS) newestStart = Math.max(newestStart, start)
    else if (freeSlot < 0) freeSlot = i
    if (start < starts[oldestSlot]!) oldestSlot = i
  }
  if (!force && (freeSlot < 0 || time - newestStart < WAVE_INTERVAL)) return -1
  const slot = freeSlot >= 0 ? freeSlot : oldestSlot
  starts[slot] = time
  return slot
}

/** Idade de cada onda em segundos, como o shader espera (<0: vaga livre). */
export function getWaveAges(starts: number[], time: number): number[] {
  return starts.map(start => (time - start < WAVE_SECONDS ? time - start : -1))
}

// Telas de acesso começam pretas e ganham cor na primeira passada do mouse pelo cartão. O shader
// recebe a idade da revelação em segundos (<0: ainda preto). Fora delas (ou com "reduzir
// movimento", sem onda nenhuma) o fundo já nasce revelado.
export const REVEALED = 1e3
export function getRevealAge(isDark: boolean, revealStart: number | null, time: number): number {
  if (!isDark) return REVEALED
  return revealStart === null ? -1 : time - revealStart
}

// O gesto que revela a tela de acesso é o mouse se mexendo para dentro de um cartão parado. Um
// cartão que rola para baixo de um cursor parado (o fim da landing) não conta: a cor surgiria no
// meio da rolagem e a surpresa iria embora. O cartão conta como parado depois de CARD_SETTLE_SECONDS
// sem sair do lugar; o mouse conta como mexido se o último movimento foi há no máximo um ou dois quadros.
export const CARD_SETTLE_SECONDS = 0.4
export const POINTER_FRESH_SECONDS = 0.1

export function isDeliberateEntry({ isInsideCard, pointerIdleSeconds, cardIdleSeconds }: { isInsideCard: boolean; pointerIdleSeconds: number; cardIdleSeconds: number }): boolean {
  return isInsideCard && pointerIdleSeconds <= POINTER_FRESH_SECONDS && cardIdleSeconds >= CARD_SETTLE_SECONDS
}

/** Retângulo na tela. Os campos seguem o DOMRect para aceitar getBoundingClientRect() direto. */
export interface Box { left: number; top: number; width: number; height: number }

// Um elemento da página no espaço do shader: centro e meia-largura/meia-altura.
export function boxToFabric(box: Box, width: number, height: number) {
  const center = toFabricSpace(box.left + box.width / 2, box.top + box.height / 2, width, height)
  return { x: center.x, y: center.y, halfWidth: box.width / 2 / height, halfHeight: box.height / 2 / height }
}

export function isInside(box: Box, x: number, y: number): boolean {
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
}

// Para onde o cartão inclina: -1..1 em cada eixo, a partir do centro, na direção do cursor.
export function getTiltDirection(box: Box, x: number, y: number): Point {
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  return {
    x: clamp((x - (box.left + box.width / 2)) / (box.width / 2)),
    y: clamp((y - (box.top + box.height / 2)) / (box.height / 2)),
  }
}
