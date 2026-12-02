// Ritmo da coreografia de entrada das telas (GSAP). Funções puras: testáveis sem DOM.

export const SUAVIZACAO_TEXTO = 'expo.out'
export const SUAVIZACAO_BLOCO = 'power3.out'

/** Blocos de uma página que entram em cascata (filhos diretos destes contêineres). */
export const CONTEINERES_BLOCO = ['.pagina-pilha', '.detalhe-disposicao', '.configuracoes-conteudo']

/** Elementos internos que entram depois do bloco que os contém. */
export const ALVOS_INTERNOS = [
  '.metrica-cartao',
  '.atividade-item',
  '.navegacao-secoes a',
  '.carteira-filtros > *',
  '.grafico-linha-controles > *',
]

/** Quantas linhas de tabela entram em cascata; as demais aparecem com o bloco. */
export const MAXIMO_LINHAS = 10

/**
 * Intervalo entre itens de uma cascata: `each` por item, mas sem que o total passe de `total`
 * segundos — listas longas ficam mais apertadas em vez de mais demoradas.
 */
export function intervaloCascata(quantidade: number, cada = 0.07, total = 0.35): number {
  if (quantidade <= 1) return 0
  return Math.min(cada, total / (quantidade - 1))
}

type Caixa = { top: number; bottom: number }

/**
 * Separa os blocos que aparecem na tela ao abrir a página (entram na timeline) dos que estão
 * abaixo da dobra (entram ao rolar). Um bloco conta como visível se começa antes de 92% da altura.
 */
export function separarDobra<T>(itens: T[], caixa: (item: T) => Caixa, alturaJanela: number): { visiveis: T[]; abaixo: T[] } {
  const limite = alturaJanela * 0.92
  const visiveis: T[] = []
  const abaixo: T[] = []
  for (const item of itens) (caixa(item).top < limite ? visiveis : abaixo).push(item)
  return { visiveis, abaixo }
}

/** Valor exibido numa contagem: parte de zero e chega exatamente ao alvo no fim. */
export function valorContagem(progresso: number, alvo: number): number {
  if (!Number.isFinite(alvo)) return alvo
  const p = Math.min(1, Math.max(0, progresso))
  return p >= 1 ? alvo : alvo * p
}
