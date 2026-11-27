// Regras puras do fundo de candles: intensidade por tela, deslizamento da luz e da intensidade,
// e redução de resolução em máquinas lentas. Portado do tecido holográfico do slides-prova.

export type CandleFabricMood = 'access' | 'app'

// Telas de acesso mostram o tecido inteiro; atrás dos painéis do app ele fica contido.
export const MOOD: Record<CandleFabricMood, number> = { access: 0.8, app: 0.35 }

export function intensityFor(mood: CandleFabricMood): number {
  return MOOD[mood] ?? MOOD.app
}

// Só a tela de acesso tem o "holofote" que segue o mouse; no app a luz fica difusa e orbita
// sozinha, para não aparecer como um borrão através dos painéis.
export function hasSpotlight(mood: CandleFabricMood): boolean {
  return mood === 'access'
}

// Aproximação exponencial: independe da taxa de quadros e nunca passa do alvo.
export function stepToward(current: number, target: number, dt: number, tau: number): number {
  if (!(tau > 0) || !(dt > 0)) return dt > 0 ? target : current
  return target + (current - target) * Math.exp(-dt / tau)
}

export interface Point { x: number; y: number }

// Onde a luz descansa sem mouse: uma elipse lenta na metade de cima, para o brilho continuar
// varrendo as dobras. Coordenadas 0..1, y para baixo.
export function orbitLight(seconds: number): Point {
  const t = seconds * 0.11
  return {
    x: 0.5 + 0.34 * Math.cos(t) + 0.06 * Math.cos(t * 2.3 + 1.2),
    y: 0.36 + 0.2 * Math.sin(t * 0.8) + 0.05 * Math.sin(t * 1.7 + 0.4),
  }
}

export interface QualityLevel { scale: number; maxPixels: number; interval: number }

// Resolução cheia primeiro; máquinas mais lentas descem a partir daí.
export const QUALITY: readonly QualityLevel[] = [
  { scale: 1, maxPixels: 2.4e6, interval: 0 },
  { scale: 0.75, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.6, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.5, maxPixels: 1.6e6, interval: 0 },
  { scale: 0.5, maxPixels: 1.6e6, interval: 1000 / 30 },
]

// Cada janela de quadros é julgada uma vez: janelas lentas descem um nível. O nível nunca volta a
// subir na sessão, para a imagem não pulsar entre tamanhos.
export function nextQuality(level: number, averageFrameMs: number, slowMs = 24): number {
  if (!(averageFrameMs > slowMs)) return level
  return Math.min(level + 1, QUALITY.length - 1)
}

// Tamanho do buffer de desenho: uma fração dos pixels CSS, nunca acima de `maxPixels`.
export function bufferSize(width: number, height: number, devicePixelRatio: number, scale: number, maxPixels = 1.6e6) {
  const ratio = Math.min(devicePixelRatio || 1, 1.5) * scale
  let w = Math.max(1, Math.round(width * ratio))
  let h = Math.max(1, Math.round(height * ratio))
  const over = (w * h) / maxPixels
  if (over > 1) {
    const k = 1 / Math.sqrt(over)
    w = Math.max(1, Math.round(w * k))
    h = Math.max(1, Math.round(h * k))
  }
  return { width: w, height: h }
}

// Pixels CSS (y para baixo) para o espaço do shader: centrado, y para cima, uma unidade = altura da tela.
export function toFabricSpace(x: number, y: number, width: number, height: number): Point {
  return { x: (x - width / 2) / height, y: (height / 2 - y) / height }
}

// Presença da mira de gráfico: surge rápido com o mouse na janela e some devagar quando ele sai.
export function cursorGlow(previous: number, present: boolean, dt: number): number {
  return stepToward(previous, present ? 1 : 0, dt, present ? 0.25 : 0.6)
}

// Evento que a tela de acesso dispara ao continuar com o Google: detail = { x, y } em pixels CSS.
export const SURGE_EVENT = 'candle-fabric:surge'
export const SURGE_SECONDS = 1.2

// Força da onda de choque (0..1) pela idade em segundos: sobe em 80 ms e cai até zero em 1,2 s.
export function surgeLevel(age: number): number {
  if (!(age >= 0) || age >= SURGE_SECONDS) return 0
  const decay = 1 - age / SURGE_SECONDS
  return Math.min(age / 0.08, 1) * decay * decay
}

// Telas de acesso começam pretas e ganham cor na primeira passada do mouse pelo cartão. O shader
// recebe [idade da revelação em segundos (<0: ainda preto), 1 se a onda atual é a que revela].
// Fora delas (ou com "reduzir movimento", sem onda nenhuma) o fundo já nasce revelado.
export const REVEALED = 1e3
export function revealUniform(dark: boolean, revealStart: number | null, rippleStart: number, time: number): [number, number] {
  if (!dark) return [REVEALED, 0]
  if (revealStart === null) return [-1, 0]
  return [time - revealStart, rippleStart === revealStart ? 1 : 0]
}

export interface Box { left: number; top: number; width: number; height: number }

// Um elemento da página no espaço do shader: centro e meia-largura/meia-altura.
export function boxToFabric(box: Box, width: number, height: number) {
  const centre = toFabricSpace(box.left + box.width / 2, box.top + box.height / 2, width, height)
  return { x: centre.x, y: centre.y, halfWidth: box.width / 2 / height, halfHeight: box.height / 2 / height }
}

export function isInside(box: Box, x: number, y: number): boolean {
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
}

// Para onde o cartão inclina: -1..1 em cada eixo, a partir do centro, na direção do cursor.
export function tiltToward(box: Box, x: number, y: number): Point {
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  return {
    x: clamp((x - (box.left + box.width / 2)) / (box.width / 2)),
    y: clamp((y - (box.top + box.height / 2)) / (box.height / 2)),
  }
}
