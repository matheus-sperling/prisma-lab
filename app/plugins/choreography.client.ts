// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura. A entrada animada é só do primeiro acesso: ao trocar de página pelo
// menu a nova surge pronta, sem nada sumir e reaparecer (sem piscar).
export default defineNuxtPlugin((nuxtApp) => {
  let first = true
  const content = () => document.getElementById('conteudo')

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
    if (main) enterPage(main, entering)
    releaseChoreography()
  })
})
