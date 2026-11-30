import { defineEventHandler } from 'h3'
export default defineEventHandler(() => ({
  aplicacao: 'Prisma Lab',
  versao: '1.0.0',
  configurado: !!(process.env.DATABASE_URL && process.env.NUXT_APP_SECRET && (process.env.ADMIN_GOOGLE_EMAIL || process.env.ADMIN_PASSWORD_HASH)),
  ambiente: 'Binance Spot Demo',
}))
