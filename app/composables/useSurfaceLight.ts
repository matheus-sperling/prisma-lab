// Borda viva dos painéis: acende o anel de 1px (.panel::before) perto do cursor.
// Um único pointermove passivo, processado uma vez por quadro. Em cada quadro todas as medidas
// são lidas antes de qualquer escrita, para não forçar layout elemento a elemento; só são gravados
// os valores que mudaram. Toque e "reduzir movimento" ficam com a borda estática.
const SELECTOR = '.panel, .metrics-grid, [data-surface]'
const REACH = 160 // px além da borda em que a luz ainda alcança o painel

export function surfaceProximity(rect: { left: number; top: number; right: number; bottom: number }, x: number, y: number, reach = REACH): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right)
  const dy = Math.max(rect.top - y, 0, y - rect.bottom)
  return Math.max(0, 1 - Math.hypot(dx, dy) / reach)
}

export function useSurfaceLight() {
  if (import.meta.server) return
  let frame = 0
  let pointer: { x: number; y: number } | null = null
  let lit = new Set<HTMLElement>()
  const written = new WeakMap<HTMLElement, string>()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

  function paint() {
    frame = 0
    const elements = pointer && !motion.matches ? Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)) : []
    // 1) Leituras.
    const reads = elements.map((element) => {
      const rect = element.getBoundingClientRect()
      const proximity = pointer ? surfaceProximity(rect, pointer.x, pointer.y) : 0
      return { element, rect, proximity }
    })
    // 2) Escritas.
    const next = new Set<HTMLElement>()
    for (const { element, rect, proximity } of reads) {
      if (proximity <= 0) continue
      next.add(element)
      const value = `${Math.round(pointer!.x - rect.left)}|${Math.round(pointer!.y - rect.top)}|${proximity.toFixed(2)}`
      if (written.get(element) === value) continue
      written.set(element, value)
      element.style.setProperty('--sx', `${Math.round(pointer!.x - rect.left)}px`)
      element.style.setProperty('--sy', `${Math.round(pointer!.y - rect.top)}px`)
      element.style.setProperty('--sl', proximity.toFixed(2))
    }
    for (const element of lit) {
      if (next.has(element)) continue
      element.style.setProperty('--sl', '0')
      written.delete(element)
    }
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
