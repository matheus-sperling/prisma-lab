// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura — então a entrada começa sem piscar o conteúdo.
export default defineNuxtPlugin((nuxtApp) => {
  let first = true
  const content = () => document.getElementById('conteudo')

  nuxtApp.hook('page:start', () => {
    if (!first) leavePage(content())
  })
  nuxtApp.hook('page:finish', () => {
    const main = content()
    if (first) {
      first = false
      enterShell(main?.closest<HTMLElement>('.app-shell') ?? null)
    }
    // Telas de acesso (sem layout) têm a própria entrada no AccessScreen.
    if (main) enterPage(main)
    releaseChoreography()
  })
})
