import { defineEventHandler } from 'h3'
export default defineEventHandler(() => ({
  application: 'Prisma Lab',
  version: '1.0.0',
  isConfigured: !!(process.env.DATABASE_URL && process.env.NUXT_APP_SECRET && (process.env.ADMIN_GOOGLE_EMAIL || process.env.ADMIN_PASSWORD_HASH)),
  environment: 'Binance Spot Demo',
}))
