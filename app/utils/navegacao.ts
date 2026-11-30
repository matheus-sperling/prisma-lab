// Navegação do laboratório: a mesma fonte alimenta a sidebar e o "eyebrow" dos títulos.
export interface LinkNavegacao { destino: string; rotulo: string; icone: string }
export interface GrupoNavegacao { titulo: string; links: LinkNavegacao[] }

export const GRUPOS_NAVEGACAO: GrupoNavegacao[] = [
  {
    titulo: 'Acompanhamento',
    links: [
      { destino: '/', rotulo: 'Visão geral', icone: 'i-lucide-layout-dashboard' },
      { destino: '/mercado', rotulo: 'Mercado ao vivo', icone: 'i-lucide-chart-candlestick' },
      { destino: '/operacoes', rotulo: 'Operações demo', icone: 'i-lucide-arrow-left-right' },
    ],
  },
  {
    titulo: 'Pesquisa',
    links: [
      { destino: '/carteira', rotulo: 'Carteira de pesquisa', icone: 'i-lucide-layers' },
      { destino: '/estrategias', rotulo: 'Estratégias', icone: 'i-lucide-workflow' },
      { destino: '/backtests', rotulo: 'Testes históricos', icone: 'i-lucide-flask-conical' },
      { destino: '/metodologia', rotulo: 'Metodologia', icone: 'i-lucide-book-open' },
    ],
  },
]

export function secaoNavegacao(caminho: string): { grupo: string; rotulo: string } {
  for (const grupo of GRUPOS_NAVEGACAO) {
    const link = grupo.links.find(item => item.destino === caminho)
    if (link) return { grupo: grupo.titulo, rotulo: link.rotulo }
  }
  return caminho === '/configuracoes' ? { grupo: 'Administração', rotulo: 'Configurações' } : { grupo: '', rotulo: '' }
}
