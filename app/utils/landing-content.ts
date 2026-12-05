// Textos da landing (página pública em /). Cada parada acompanha uma parada da câmera na cena do
// prisma. Nada de resultados aqui: experimentos e números ficam dentro do laboratório.

export interface LandingStop { id: string; title: string; text: string }

export const LANDING_STOPS: readonly LandingStop[] = [
  {
    id: 'abertura',
    title: 'Um laboratório para testar estratégias cripto',
    text: 'Indicadores técnicos aplicados às 40 criptomoedas da pesquisa, com dados ao vivo da Binance e saldo virtual.',
  },
  {
    id: 'luz',
    title: 'Entra o mercado',
    text: 'Candles e cotações chegam ao vivo da Binance Spot e se juntam ao histórico de cada moeda.',
  },
  {
    id: 'prisma',
    title: 'As regras decidem',
    text: 'RSI, médias móveis, MACD e bandas de Bollinger, combinados em condições E/OU, dizem quando comprar e quando vender.',
  },
  {
    id: 'espectro',
    title: 'Sai um sinal para cada moeda',
    text: 'São 40 criptomoedas da seleção final da pesquisa, de redes de camada um a stablecoins, cada uma seguindo as mesmas regras.',
  },
  {
    id: 'teste',
    title: 'Testado antes, acompanhado depois',
    text: 'Backtests no histórico e experimentos na conta Demo da Binance: ordens de verdade, saldo virtual, nenhum dinheiro real.',
  },
  {
    id: 'autoria',
    title: 'Quem fez',
    text: 'O laboratório é a parte prática de um trabalho de conclusão de curso.',
  },
  {
    id: 'porta',
    title: 'Entre no Prisma Lab',
    text: 'Experimentos, operações e resultados ficam no laboratório. O acesso é por convite, com a Conta do Google.',
  },
]

export interface Authorship { author: string; advisor: string; thesisTitle: string; course: string; institution: string; year: string }

// PREENCHER antes de divulgar: troque cada '[PREENCHER: …]' pelo valor real.
export const AUTHORSHIP: Authorship = {
  author: '[PREENCHER: nome do autor]',
  advisor: '[PREENCHER: nome do orientador, com título]',
  thesisTitle: '[PREENCHER: título do TCC]',
  course: '[PREENCHER: curso]',
  institution: '[PREENCHER: instituição]',
  year: '[PREENCHER: ano]',
}

const PLACEHOLDER_PREFIX = '[PREENCHER'

/** Campos de autoria que ainda estão com o texto provisório. */
export function getMissingAuthorship(authorship: Authorship): (keyof Authorship)[] {
  return (Object.keys(authorship) as (keyof Authorship)[]).filter(key => authorship[key].startsWith(PLACEHOLDER_PREFIX))
}

export const LANDING_SEO = {
  title: 'Prisma Lab · Laboratório de estratégias cripto',
  description: 'Laboratório de pesquisa acadêmica que testa estratégias com indicadores técnicos em 40 criptomoedas, com dados ao vivo da Binance e saldo virtual.',
}
