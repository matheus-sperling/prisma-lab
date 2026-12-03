// Borda viva dos painéis: acende o anel de 1px (.painel::before) perto do cursor.
// Um único pointermove passivo, processado uma vez por quadro. Em cada quadro todas as medidas
// são lidas antes de qualquer escrita, para não forçar layout elemento a elemento; só são gravados
// os valores que mudaram. No toque a borda fica estática.
// Elementos com [data-tilt] também recebem --tilt-x/--tilt-y (0–1, posição do cursor sobre eles) e
// data-tilting enquanto o cursor está em cima, para inclinar.
const SELECTOR = '.panel, .metrics-grid, [data-surface]'
const REACH = 160 // px além da borda em que a luz ainda alcança o painel

type Rect = { left: number; top: number; right: number; bottom: number }

export function getSurfaceProximity(rect: Rect, x: number, y: number, reach = REACH): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right)
  const dy = Math.max(rect.top - y, 0, y - rect.bottom)
  return Math.max(0, 1 - Math.hypot(dx, dy) / reach)
}

/** Posição do cursor normalizada (0–1) dentro do retângulo, ou null fora dele. */
export function getTiltPoint(rect: Rect, x: number, y: number): { x: number; y: number } | null {
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  if (width <= 0 || height <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null
  return { x: (x - rect.left) / width, y: (y - rect.top) / height }
}

export function useSurfaceLight() {
  if (import.meta.server) return
  let frame = 0
  let pointer: { x: number; y: number } | null = null
  let litElements = new Set<HTMLElement>()
  const writtenValues = new WeakMap<HTMLElement, string>()

  function rest(element: HTMLElement) {
    element.style.setProperty('--light', '0')
    if (element.hasAttribute('data-tilt')) {
      element.removeAttribute('data-tilting')
      element.style.setProperty('--tilt-x', '.5')
      element.style.setProperty('--tilt-y', '.5')
    }
    writtenValues.delete(element)
  }

  function paint() {
    frame = 0
    const elements = pointer ? Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)) : []
    // 1) Leituras.
    const readings = elements.map((element) => {
      const rect = element.getBoundingClientRect()
      const proximity = pointer ? getSurfaceProximity(rect, pointer.x, pointer.y) : 0
      const tilt = pointer && element.hasAttribute('data-tilt') ? getTiltPoint(rect, pointer.x, pointer.y) : null
      return { element, rect, proximity, tilt }
    })
    // 2) Escritas.
    const nearElements = new Set<HTMLElement>()
    for (const { element, rect, proximity, tilt } of readings) {
      if (proximity <= 0) continue
      nearElements.add(element)
      const sx = Math.round(pointer!.x - rect.left)
      const sy = Math.round(pointer!.y - rect.top)
      const tx = tilt ? tilt.x.toFixed(2) : '.5'
      const ty = tilt ? tilt.y.toFixed(2) : '.5'
      const value = `${sx}|${sy}|${proximity.toFixed(2)}|${tx}|${ty}`
      if (writtenValues.get(element) === value) continue
      writtenValues.set(element, value)
      element.style.setProperty('--light-x', `${sx}px`)
      element.style.setProperty('--light-y', `${sy}px`)
      element.style.setProperty('--light', proximity.toFixed(2))
      if (element.hasAttribute('data-tilt')) {
        element.style.setProperty('--tilt-x', tx)
        element.style.setProperty('--tilt-y', ty)
        element.toggleAttribute('data-tilting', Boolean(tilt))
      }
    }
    for (const element of litElements) if (!nearElements.has(element)) rest(element)
    litElements = nearElements
  }
  const requestPaint = () => { if (!frame) frame = requestAnimationFrame(paint) }
  const handlePointerMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    pointer = { x: event.clientX, y: event.clientY }
    requestPaint()
  }
  const handlePointerOut = (event: PointerEvent) => { if (!event.relatedTarget) { pointer = null; requestPaint() } }

  onMounted(() => {
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('scroll', requestPaint, { passive: true, capture: true })
    document.addEventListener('pointerout', handlePointerOut, { passive: true })
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('scroll', requestPaint, { capture: true })
    document.removeEventListener('pointerout', handlePointerOut)
    if (frame) cancelAnimationFrame(frame)
  })
}
