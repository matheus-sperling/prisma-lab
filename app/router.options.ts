import type { RouterConfig } from '@nuxt/schema'

// A rolagem é resolvida na hora da navegação, sem esperar o carregamento da página: a nova página
// sempre abre no topo (a coreografia de entrada mede o que está na tela a partir daí).
export default <RouterConfig>{
  scrollBehavior(to, from, savedPosition) {
    // A landing sempre começa na abertura (o voo da câmera depende da rolagem), salvo com âncora.
    if (to.path === '/' && !to.hash) return { left: 0, top: 0 }
    // O login do fim só existe depois de montado: a própria landing pula até ele.
    if (to.path === '/' && to.hash === '#porta') return false
    if (savedPosition) return savedPosition
    // Âncora: o título da seção para logo abaixo da barra superior fixa, não atrás dela.
    if (to.hash) {
      const topBarHeight = import.meta.client ? document.querySelector<HTMLElement>('.top-bar')?.offsetHeight ?? 0 : 0
      return { el: to.hash, top: topBarHeight + 12, behavior: 'smooth' }
    }
    if (to.path === from.path) return false
    return { left: 0, top: 0 }
  },
}
