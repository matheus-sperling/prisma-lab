// Borda viva dos painéis: acende o anel de 1px (.painel::before) perto do cursor.
// Um único pointermove passivo, processado uma vez por quadro. Em cada quadro todas as medidas
// são lidas antes de qualquer escrita, para não forçar layout elemento a elemento; só são gravados
// os valores que mudaram. No toque a borda fica estática.
// Elementos com [data-inclinacao] também recebem --inclinacao-x/--inclinacao-y (0–1, posição do cursor sobre eles) e
// data-inclinando enquanto o cursor está em cima, para inclinar.
const SELETOR = '.painel, .metricas-grade, [data-superficie]'
const ALCANCE = 160 // px além da borda em que a luz ainda alcança o painel

type Retangulo = { left: number; top: number; right: number; bottom: number }

export function proximidadeSuperficie(retangulo: Retangulo, x: number, y: number, alcance = ALCANCE): number {
  const dx = Math.max(retangulo.left - x, 0, x - retangulo.right)
  const dy = Math.max(retangulo.top - y, 0, y - retangulo.bottom)
  return Math.max(0, 1 - Math.hypot(dx, dy) / alcance)
}

/** Posição do cursor normalizada (0–1) dentro do retângulo, ou null fora dele. */
export function pontoInclinacao(retangulo: Retangulo, x: number, y: number): { x: number; y: number } | null {
  const largura = retangulo.right - retangulo.left
  const altura = retangulo.bottom - retangulo.top
  if (largura <= 0 || altura <= 0 || x < retangulo.left || x > retangulo.right || y < retangulo.top || y > retangulo.bottom) return null
  return { x: (x - retangulo.left) / largura, y: (y - retangulo.top) / altura }
}

export function useLuzSuperficie() {
  if (import.meta.server) return
  let quadro = 0
  let ponteiro: { x: number; y: number } | null = null
  let acesos = new Set<HTMLElement>()
  const escritos = new WeakMap<HTMLElement, string>()

  function repousar(elemento: HTMLElement) {
    elemento.style.setProperty('--luz', '0')
    if (elemento.hasAttribute('data-inclinacao')) {
      elemento.removeAttribute('data-inclinando')
      elemento.style.setProperty('--inclinacao-x', '.5')
      elemento.style.setProperty('--inclinacao-y', '.5')
    }
    escritos.delete(elemento)
  }

  function pintar() {
    quadro = 0
    const elementos = ponteiro ? Array.from(document.querySelectorAll<HTMLElement>(SELETOR)) : []
    // 1) Leituras.
    const leituras = elementos.map((elemento) => {
      const retangulo = elemento.getBoundingClientRect()
      const proximidade = ponteiro ? proximidadeSuperficie(retangulo, ponteiro.x, ponteiro.y) : 0
      const inclinacao = ponteiro && elemento.hasAttribute('data-inclinacao') ? pontoInclinacao(retangulo, ponteiro.x, ponteiro.y) : null
      return { elemento, retangulo, proximidade, inclinacao }
    })
    // 2) Escritas.
    const proximos = new Set<HTMLElement>()
    for (const { elemento, retangulo, proximidade, inclinacao } of leituras) {
      if (proximidade <= 0) continue
      proximos.add(elemento)
      const sx = Math.round(ponteiro!.x - retangulo.left)
      const sy = Math.round(ponteiro!.y - retangulo.top)
      const tx = inclinacao ? inclinacao.x.toFixed(2) : '.5'
      const ty = inclinacao ? inclinacao.y.toFixed(2) : '.5'
      const valor = `${sx}|${sy}|${proximidade.toFixed(2)}|${tx}|${ty}`
      if (escritos.get(elemento) === valor) continue
      escritos.set(elemento, valor)
      elemento.style.setProperty('--luz-x', `${sx}px`)
      elemento.style.setProperty('--luz-y', `${sy}px`)
      elemento.style.setProperty('--luz', proximidade.toFixed(2))
      if (elemento.hasAttribute('data-inclinacao')) {
        elemento.style.setProperty('--inclinacao-x', tx)
        elemento.style.setProperty('--inclinacao-y', ty)
        elemento.toggleAttribute('data-inclinando', Boolean(inclinacao))
      }
    }
    for (const elemento of acesos) if (!proximos.has(elemento)) repousar(elemento)
    acesos = proximos
  }
  const solicitar = () => { if (!quadro) quadro = requestAnimationFrame(pintar) }
  const aoMover = (evento: PointerEvent) => {
    if (evento.pointerType !== 'mouse') return
    ponteiro = { x: evento.clientX, y: evento.clientY }
    solicitar()
  }
  const aoSair = (evento: PointerEvent) => { if (!evento.relatedTarget) { ponteiro = null; solicitar() } }

  onMounted(() => {
    window.addEventListener('pointermove', aoMover, { passive: true })
    window.addEventListener('scroll', solicitar, { passive: true, capture: true })
    document.addEventListener('pointerout', aoSair, { passive: true })
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', aoMover)
    window.removeEventListener('scroll', solicitar, { capture: true })
    document.removeEventListener('pointerout', aoSair)
    if (quadro) cancelAnimationFrame(quadro)
  })
}
