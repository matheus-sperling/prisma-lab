// Navegação do laboratório: a mesma fonte alimenta a sidebar e o "eyebrow" dos títulos.
export interface NavigationLink { to: string; label: string; icon: string }
export interface NavigationGroup { title: string; links: NavigationLink[] }

export const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    title: 'Acompanhamento',
    links: [
      { to: '/painel', label: 'Visão geral', icon: 'i-lucide-layout-dashboard' },
      { to: '/mercado', label: 'Mercado ao vivo', icon: 'i-lucide-chart-candlestick' },
      { to: '/operacoes', label: 'Operações demo', icon: 'i-lucide-arrow-left-right' },
    ],
  },
  {
    title: 'Pesquisa',
    links: [
      { to: '/carteira', label: 'Carteira de pesquisa', icon: 'i-lucide-layers' },
      { to: '/estrategias', label: 'Estratégias', icon: 'i-lucide-workflow' },
      { to: '/backtests', label: 'Testes históricos', icon: 'i-lucide-flask-conical' },
      { to: '/metodologia', label: 'Metodologia', icon: 'i-lucide-book-open' },
    ],
  },
]

export function getNavigationSection(path: string): { group: string; label: string } {
  for (const group of NAVIGATION_GROUPS) {
    const link = group.links.find(item => item.to === path)
    if (link) return { group: group.title, label: link.label }
  }
  return path === '/configuracoes' ? { group: 'Administração', label: 'Configurações' } : { group: '', label: '' }
}
