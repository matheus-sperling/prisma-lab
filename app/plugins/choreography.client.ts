// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura. No desktop a entrada animada é só do primeiro acesso: ao trocar de
// página pela barra lateral a nova surge pronta, sem nada sumir e reaparecer (sem piscar). No
// celular a troca acontece atrás do menu deslizante, então a página nova entra animada assim que o
// menu termina de sair (`menu-closes-at`, marcado pelo layout).
export default defineNuxtPlugin((nuxtApp) => {
  let first = true
  const content = () => document.getElementById('conteudo')
  const compact = window.matchMedia('(width <= 64rem)')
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
      else if (compact.matches) enterPage(main, true, { quick: true, delay: Math.max(0, menuClosesAt.value - performance.now()) / 1000 })
      else enterPage(main, false)
    }
    releaseChoreography()
  })
})
