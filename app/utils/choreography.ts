// Ritmo da coreografia de entrada das telas (GSAP). Funções puras: testáveis sem DOM.

export const EASE_TEXT = 'expo.out'
export const EASE_BLOCK = 'power3.out'

/** Blocos de uma página que entram em cascata (filhos diretos destes contêineres). */
export const BLOCK_CONTAINERS = ['.page-stack', '.detail-layout', '.settings-content']

/** Elementos internos que entram depois do bloco que os contém. */
export const INNER_TARGETS = [
  '.metric-card',
  '.activity-item',
  '.section-nav a',
  '.portfolio-filters > *',
  '.chart-line-controls > *',
]

/** Quantas linhas de tabela entram em cascata; as demais aparecem com o bloco. */
export const MAX_ROWS = 10

/**
 * Intervalo entre itens de uma cascata: `each` por item, mas sem que o total passe de `total`
 * segundos — listas longas ficam mais apertadas em vez de mais demoradas.
 */
export function staggerFor(count: number, each = 0.07, total = 0.35): number {
  if (count <= 1) return 0
  return Math.min(each, total / (count - 1))
}

type Box = { top: number; bottom: number }

/**
 * Separa os blocos que aparecem na tela ao abrir a página (entram na timeline) dos que estão
 * abaixo da dobra (entram ao rolar). Um bloco conta como visível se começa antes de 92% da altura.
 */
export function splitFold<T>(items: T[], box: (item: T) => Box, viewportHeight: number): { visible: T[]; below: T[] } {
  const limit = viewportHeight * 0.92
  const visible: T[] = []
  const below: T[] = []
  for (const item of items) (box(item).top < limit ? visible : below).push(item)
  return { visible, below }
}

/** Valor exibido numa contagem: parte de zero e chega exatamente ao alvo no fim. */
export function countUpValue(progress: number, target: number): number {
  if (!Number.isFinite(target)) return target
  const p = Math.min(1, Math.max(0, progress))
  return p >= 1 ? target : target * p
}
