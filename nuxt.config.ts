import { config } from 'dotenv'

config({ path: '.env.local', quiet: true })

export default defineNuxtConfig({
  compatibilityDate: '2026-11-05',
  modules: ['@nuxt/ui', 'nuxt-auth-utils'],
  css: ['@fontsource-variable/geist', '@fontsource-variable/geist-mono', '~/assets/css/main.css'],
  icon: { clientBundle: { scan: { globInclude: ['app/**/*.vue'] } } },
  devtools: { enabled: false },
  app: {
    head: {
      title: 'Prisma Lab · Estratégias cripto',
      htmlAttrs: { lang: 'pt-BR' },
      meta: [{ name: 'description', content: 'Laboratório de indicadores e operações Binance Spot Demo para pesquisa acadêmica.' }],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      // Esconde a tela até a coreografia de entrada assumir (sem piscar o HTML do servidor).
      // Sem JS ou com "reduzir movimento" nada fica escondido; o CSS revela tudo se o JS falhar.
      script: [{ innerHTML: "if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.dataset.choreo='pending'", tagPosition: 'head' }],
    },
  },
  colorMode: { preference: 'dark', fallback: 'dark' },
  runtimeConfig: { session: { name: 'prisma-lab-session' } },
  nitro: {
    vercel: { functions: { maxDuration: 300 } },
    externals: { inline: ['decimal.js'] },
  },
  routeRules: {
    '/api/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/convite': { headers: { 'Referrer-Policy': 'no-referrer' } },
    '/api/auth/google': { headers: { 'Referrer-Policy': 'no-referrer' } },
    '/**': { headers: { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' } },
  },
  typescript: { strict: true },
})
