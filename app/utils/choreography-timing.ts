// Ritmo da coreografia de entrada das telas (GSAP). Funções puras: testáveis sem DOM.

export const TEXT_EASE = 'expo.out'
export const BLOCK_EASE = 'power3.out'

/** Blocos de uma página que entram em cascata (filhos diretos destes contêineres). */
export const BLOCK_CONTAINERS = ['.page-stack', '.detail-layout', '.settings-content']

/** Elementos internos que entram depois do bloco que os contém. */
export const INNER_TARGETS = [
  '.metric-card',
  '.activity-item',
  '.section-navigation a',
  '.portfolio-filters > *',
  '.line-chart-controls > *',
]

/** Quantas linhas de tabela entram em cascata; as demais aparecem com o bloco. */
export const MAX_STAGGERED_ROWS = 10

/**
 * Intervalo entre itens de uma cascata: `each` por item, mas sem que o total passe de `total`
 * segundos — listas longas ficam mais apertadas em vez de mais demoradas.
 */
export function getStaggerInterval(quantity: number, each = 0.07, total = 0.35): number {
  if (quantity <= 1) return 0
  return Math.min(each, total / (quantity - 1))
}

type Box = { top: number; bottom: number }

/**
 * Separa os blocos que aparecem na tela ao abrir a página (entram na timeline) dos que estão
 * abaixo da dobra (entram ao rolar). Um bloco conta como visível se começa antes de 92% da altura.
 */
export function splitAtFold<T>(items: T[], getBox: (item: T) => Box, windowHeight: number): { visible: T[]; below: T[] } {
  const limit = windowHeight * 0.92
  const visible: T[] = []
  const below: T[] = []
  for (const item of items) (getBox(item).top < limit ? visible : below).push(item)
  return { visible, below }
}

/** Valor exibido numa contagem: parte de zero e chega exatamente ao alvo no fim. */
export function getCountValue(progress: number, target: number): number {
  if (!Number.isFinite(target)) return target
  const p = Math.min(1, Math.max(0, progress))
  return p >= 1 ? target : target * p
}
