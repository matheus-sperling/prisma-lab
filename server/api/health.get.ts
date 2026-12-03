import { defineEventHandler } from 'h3'
export default defineEventHandler(() => ({
  application: 'Prisma Lab',
  version: '1.0.0',
  isConfigured: !!(process.env.DATABASE_URL && process.env.NUXT_APP_SECRET && process.env.NUXT_OAUTH_GOOGLE_CLIENT_ID && process.env.NUXT_OAUTH_GOOGLE_CLIENT_SECRET),
  environment: 'Binance Spot Demo',
}))
