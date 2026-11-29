// Animação de clique em qualquer botão do site (plugins/press-feedback.client.ts). Funções puras:
// testáveis sem DOM.

/** O que conta como botão: controles, links que parecem botão, opções de lista, checkboxes. */
export const PRESS_SELECTOR = [
  'button',
  'a[href]',
  '[role=button]',
  '[role=tab]',
  '[role=option]',
  '[role=menuitem]',
  'summary',
  'input[type=checkbox]',
].join(',')

/** Quanto o botão afunda e por quanto tempo (ms). */
export const PRESS_SCALE = 0.955
export const PRESS_IN_MS = 90
export const PRESS_OUT_MS = 380
export const RIPPLE_MS = 520

/** Afunda até PRESS_SCALE. */
export const PRESS_IN: Keyframe[] = [{ scale: '1' }, { scale: String(PRESS_SCALE) }]
/** Volta com um leve repique, como uma mola. */
export const PRESS_OUT: Keyframe[] = [{ scale: String(PRESS_SCALE) }, { scale: '1.025', offset: 0.45 }, { scale: '1' }]
/** Ciclo completo, para o teclado (Enter/Espaço). */
export const PRESS_TAP: Keyframe[] = [{ scale: '1' }, { scale: String(PRESS_SCALE), offset: 0.22 }, { scale: '1.025', offset: 0.58 }, { scale: '1' }]

/**
 * Tecla que aciona o elemento focado: Enter em botões e links; Espaço só em botões e checkboxes
 * (num link, Espaço rola a página).
 */
export function isActivationKey(key: string, tag: string, role?: string | null): boolean {
  const element = tag.toLowerCase()
  if (element === 'input') return key === ' '
  if (key === 'Enter') return true
  if (key !== ' ') return false
  return element === 'button' || element === 'summary' || (role != null && role !== 'link')
}

/**
 * Espera antes de soltar: num toque rápido o dedo sai antes de o botão terminar de afundar; a
 * volta só começa depois, para a animação sempre aparecer inteira.
 */
export function releaseDelay(pressedAt: number, now: number, pressMs = PRESS_IN_MS): number {
  return Math.max(0, pressMs - (now - pressedAt))
}

type Rect = { left: number; top: number; width: number; height: number }

/** Círculo da onda: centrado no ponto tocado e grande o bastante para cobrir o canto mais longe. */
export function rippleGeometry(rect: Rect, x: number, y: number) {
  const offsetX = x - rect.left
  const offsetY = y - rect.top
  const radius = Math.hypot(Math.max(offsetX, rect.width - offsetX), Math.max(offsetY, rect.height - offsetY))
  return { size: radius * 2, left: offsetX - radius, top: offsetY - radius }
}

/**
 * Toque nos itens do menu ([data-press=prism]): uma luz branca se espalha até as bordas e, ao
 * encostar nelas, um traço com as cores do prisma dá uma volta na borda. Tempos em ms.
 */
export const LIGHT_MS = 300
export const RIM_DELAY_MS = 130
export const RIM_MS = 600
/** Quanto o menu do celular espera, depois do toque, antes de deslizar para fora. */
export const MENU_HOLD_MS = 320

/**
 * Ângulo (graus, sentido horário a partir das 12h, 0–360) do ponto da borda mais próximo do toque,
 * visto do centro do elemento: é onde a luz encosta primeiro e onde o traço começa.
 */
export function edgeAngle(rect: Rect, x: number, y: number): number {
  const right = rect.left + rect.width
  const bottom = rect.top + rect.height
  const px = Math.min(Math.max(x, rect.left), right)
  const py = Math.min(Math.max(y, rect.top), bottom)
  const edges: [number, number, number][] = [
    [py - rect.top, px, rect.top],
    [bottom - py, px, bottom],
    [px - rect.left, rect.left, py],
    [right - px, right, py],
  ]
  const [, ex, ey] = edges.reduce((best, edge) => (edge[0] < best[0] ? edge : best))
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const degrees = (Math.atan2(ex - cx, cy - ey) * 180) / Math.PI
  return (degrees + 360) % 360
}
