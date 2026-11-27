import type { RouterConfig } from '@nuxt/schema'

// O comportamento padrão do Nuxt espera o fim do carregamento e da transição de página
// antes de rolar; com a transição `out-in` isso às vezes não acontece e a nova página
// abre no meio. Aqui a rolagem é resolvida na hora da navegação.
export default <RouterConfig>{
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    if (to.path === from.path) return false
    return { left: 0, top: 0 }
  },
}
