// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura. No primeiro acesso entra a coreografia completa; ao trocar de página
// entra a versão rápida (blocos junto com o título, sem a área de conteúdo ficar vazia, sem piscar).
// A página antiga não esmaece: a nova assume direto. No celular a troca acontece atrás do menu
// deslizante, então a entrada espera o menu terminar de sair (`menu-closes-at`, marcado pelo layout).
export default defineNuxtPlugin((nuxtApp) => {
  let first = true
  const content = () => document.getElementById('conteudo')
  const menuClosesAt = useState('menu-closes-at', () => 0)

  nuxtApp.hook('page:start', () => {
    if (!first) leavePage(content())
  })
  nuxtApp.hook('page:finish', () => {
    const main = content()
    const entering = first
    if (first) {
      first = false
      enterShell(main?.closest<HTMLElement>('.app-shell') ?? null)
    }
    // Telas de acesso (sem layout) têm a própria entrada no AccessScreen.
    if (main) {
      if (entering) enterPage(main)
      else enterPage(main, true, { quick: true, delay: Math.max(0, menuClosesAt.value - performance.now()) / 1000 })
    }
    releaseChoreography()
  })
})
