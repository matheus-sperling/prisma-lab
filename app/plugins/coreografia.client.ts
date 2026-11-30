// Liga a coreografia ao ciclo das páginas: `page:start` só dispara quando uma nova página vai
// entrar (o Suspense do NuxtPage ficou pendente), e `page:finish` vem logo depois que ela foi
// montada, antes da pintura. No primeiro acesso entra a coreografia completa; ao trocar de página
// entra a versão rápida (blocos junto com o título, sem a área de conteúdo ficar vazia, sem piscar).
// A página antiga não esmaece: a nova assume direto. No celular a troca acontece atrás do menu
// deslizante, então a entrada espera o menu terminar de sair (`menu-fecha-em`, marcado pelo layout).
export default defineNuxtPlugin((nuxtApp) => {
  let primeira = true
  const conteudo = () => document.getElementById('conteudo')
  const menuFechaEm = useState('menu-fecha-em', () => 0)

  nuxtApp.hook('page:start', () => {
    if (!primeira) sairPagina(conteudo())
  })
  nuxtApp.hook('page:finish', () => {
    const principal = conteudo()
    const entrando = primeira
    if (primeira) {
      primeira = false
      entrarMoldura(principal?.closest<HTMLElement>('.app-moldura') ?? null)
    }
    // Telas de acesso (sem layout) têm a própria entrada na TelaAcesso.
    if (principal) {
      if (entrando) entrarPagina(principal)
      else entrarPagina(principal, true, { rapida: true, atraso: Math.max(0, menuFechaEm.value - performance.now()) / 1000 })
    }
    liberarCoreografia()
  })
})
