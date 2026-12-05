// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura. No primeiro acesso entra a coreografia completa; ao trocar de página
// entra a versão rápida (blocos junto com o título, sem a área de conteúdo ficar vazia, sem piscar).
// A página antiga não esmaece: a nova assume direto. No celular a troca acontece atrás do menu
// deslizante, então a entrada espera o menu terminar de sair (`menu-fecha-em`, marcado pelo layout).
export default defineNuxtPlugin((nuxtApp) => {
  let isFirstPage = true
  const content = () => document.getElementById('content')
  const menuClosesAt = useState('menu-closes-at', () => 0)

  nuxtApp.hook('page:start', () => {
    if (!isFirstPage) leavePage(content())
  })
  nuxtApp.hook('page:finish', () => {
    const main = content()
    const isEntering = isFirstPage
    // Só a primeira página com o shell consome a entrada completa: quem chega pela landing
    // (sem layout) e navega para o painel ainda vê o shell entrar.
    if (isFirstPage && main) {
      isFirstPage = false
      enterShell(main.closest<HTMLElement>('.app-shell'))
    }
    // Telas de acesso (sem layout) têm a própria entrada na TelaAcesso.
    if (main) {
      if (isEntering) enterPage(main)
      else enterPage(main, true, { fastEma: true, delay: Math.max(0, menuClosesAt.value - performance.now()) / 1000 })
    }
    releaseChoreography()
  })
})
