/**
 * Freio da rolagem na landing: perto do ponto ideal de cada parada (topo da seção no topo da tela,
 * com o texto todo visível e a câmera parada nela) a roda do mouse rende menos, e volta ao normal ao
 * se afastar. Só freia: nunca puxa a página nem a prende no ponto.
 */

/** Fração da rolagem normal que sobra bem no ponto ideal. */
export const MIN_SCROLL_FRICTION = .35
/** Até esta distância do ponto ideal (em alturas de tela) o freio fica no máximo. */
export const FRICTION_CORE = .12
/** A partir desta distância (em alturas de tela) a rolagem volta ao normal. */
export const FRICTION_REACH = .45

/** Multiplicador da roda (de MIN_SCROLL_FRICTION a 1) para a posição `scroll`, dadas as âncoras em px. */
export function getScrollFriction(scroll: number, anchors: readonly number[], viewportHeight: number): number {
  if (!anchors.length || viewportHeight <= 0) return 1
  let distance = Number.POSITIVE_INFINITY
  for (const anchor of anchors) distance = Math.min(distance, Math.abs(scroll - anchor))
  const ratio = (distance / viewportHeight - FRICTION_CORE) / (FRICTION_REACH - FRICTION_CORE)
  const progress = Math.min(1, Math.max(0, ratio))
  const eased = progress * progress * (3 - 2 * progress)
  return MIN_SCROLL_FRICTION + (1 - MIN_SCROLL_FRICTION) * eased
}
