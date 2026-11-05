import { defineEventHandler, useRuntimeConfig } from 'nuxt/server'
import { requireAdmin } from '../../../utils/auth'

export default defineEventHandler(async event => {
  await requireAdmin(event)
  const { oauth } = useRuntimeConfig()
  return { configured: Boolean(oauth.google.clientId && oauth.google.clientSecret) }
})
