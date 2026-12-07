import { config } from 'dotenv'

config({ path: '.env.local', quiet: true })

export default defineNuxtConfig({
  compatibilityDate: '2026-11-05',
  modules: ['@nuxt/ui', 'nuxt-auth-utils'],
  // As fontes já vêm empacotadas localmente via @fontsource-variable/*; desativar o @nuxt/fonts
  // evita buscas externas durante o build na Vercel (que falham por ETIMEDOUT quando um provedor oscila).
  ui: { fonts: false },
  css: ['@fontsource-variable/geist', '@fontsource-variable/geist-mono', '~/assets/css/main.css'],
  icon: { clientBundle: { scan: { globInclude: ['app/**/*.vue', 'app/utils/navigation.ts'] } } },
  devtools: { enabled: false },
  app: {
    head: {
      title: 'Prisma Lab · Estratégias cripto',
      htmlAttrs: { lang: 'pt-BR' },
      // viewport-fit=cover: o layout usa env(safe-area-inset-*) para não ficar sob o notch e a barra de gestos.
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [
        { name: 'description', content: 'Laboratório de indicadores e operações Binance Spot Demo para pesquisa acadêmica.' },
        { name: 'theme-color', content: '#07080a' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      // Esconde a tela até a coreografia de entrada assumir (sem piscar o HTML do servidor).
      // Sem JS nada fica escondido; o CSS revela tudo se o JS falhar.
      script: [{ innerHTML: "document.documentElement.dataset.choreography='pending'", tagPosition: 'head' }],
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
