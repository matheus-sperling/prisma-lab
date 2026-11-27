// Borda viva dos painéis: acende o anel de 1px (.panel::before) perto do cursor.
// Um único pointermove passivo, processado uma vez por quadro. Em cada quadro todas as medidas
// são lidas antes de qualquer escrita, para não forçar layout elemento a elemento; só são gravados
// os valores que mudaram. Toque e "reduzir movimento" ficam com a borda estática.
// Elementos com [data-tilt] também recebem --tx/--ty (0–1, posição do cursor sobre eles) e
// data-tilting enquanto o cursor está em cima, para inclinar e mover o reflexo holográfico.
const SELECTOR = '.panel, .metrics-grid, [data-surface]'
const REACH = 160 // px além da borda em que a luz ainda alcança o painel

type Rect = { left: number; top: number; right: number; bottom: number }

export function surfaceProximity(rect: Rect, x: number, y: number, reach = REACH): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right)
  const dy = Math.max(rect.top - y, 0, y - rect.bottom)
  return Math.max(0, 1 - Math.hypot(dx, dy) / reach)
}

/** Posição do cursor normalizada (0–1) dentro do retângulo, ou null fora dele. */
export function tiltPoint(rect: Rect, x: number, y: number): { x: number; y: number } | null {
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  if (width <= 0 || height <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null
  return { x: (x - rect.left) / width, y: (y - rect.top) / height }
}

export function useSurfaceLight() {
  if (import.meta.server) return
  let frame = 0
  let pointer: { x: number; y: number } | null = null
  let lit = new Set<HTMLElement>()
  const written = new WeakMap<HTMLElement, string>()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

  function rest(element: HTMLElement) {
    element.style.setProperty('--sl', '0')
    if (element.hasAttribute('data-tilt')) {
      element.removeAttribute('data-tilting')
      element.style.setProperty('--tx', '.5')
      element.style.setProperty('--ty', '.5')
    }
    written.delete(element)
  }

  function paint() {
    frame = 0
    const elements = pointer && !motion.matches ? Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)) : []
    // 1) Leituras.
    const reads = elements.map((element) => {
      const rect = element.getBoundingClientRect()
      const proximity = pointer ? surfaceProximity(rect, pointer.x, pointer.y) : 0
      const tilt = pointer && element.hasAttribute('data-tilt') ? tiltPoint(rect, pointer.x, pointer.y) : null
      return { element, rect, proximity, tilt }
    })
    // 2) Escritas.
    const next = new Set<HTMLElement>()
    for (const { element, rect, proximity, tilt } of reads) {
      if (proximity <= 0) continue
      next.add(element)
      const sx = Math.round(pointer!.x - rect.left)
      const sy = Math.round(pointer!.y - rect.top)
      const tx = tilt ? tilt.x.toFixed(2) : '.5'
      const ty = tilt ? tilt.y.toFixed(2) : '.5'
      const value = `${sx}|${sy}|${proximity.toFixed(2)}|${tx}|${ty}`
      if (written.get(element) === value) continue
      written.set(element, value)
      element.style.setProperty('--sx', `${sx}px`)
      element.style.setProperty('--sy', `${sy}px`)
      element.style.setProperty('--sl', proximity.toFixed(2))
      if (element.hasAttribute('data-tilt')) {
        element.style.setProperty('--tx', tx)
        element.style.setProperty('--ty', ty)
        element.toggleAttribute('data-tilting', Boolean(tilt))
      }
    }
    for (const element of lit) if (!next.has(element)) rest(element)
    lit = next
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(paint) }
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    pointer = { x: event.clientX, y: event.clientY }
    request()
  }
  const onLeave = (event: PointerEvent) => { if (!event.relatedTarget) { pointer = null; request() } }

  onMounted(() => {
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', request, { passive: true, capture: true })
    document.addEventListener('pointerout', onLeave, { passive: true })
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('scroll', request, { capture: true })
    document.removeEventListener('pointerout', onLeave)
    if (frame) cancelAnimationFrame(frame)
  })
}
