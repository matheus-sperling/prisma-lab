import { defineEventHandler } from 'h3'
export default defineEventHandler(() => ({ app: 'Prisma Lab', version: '1.0.0', configured: !!(process.env.DATABASE_URL && process.env.ADMIN_PASSWORD_HASH && process.env.NUXT_APP_SECRET), environment: 'BINANCE_SPOT_DEMO' }))
