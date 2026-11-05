import { defineEventHandler } from 'nuxt/server'
import { eq } from 'drizzle-orm'
import { getDb } from '../../db'
import { userProfiles } from '../../db/schema'
import { requireAdmin } from '../../utils/auth'

export default defineEventHandler(async event => {
  const user = await requireAdmin(event)
  await getDb().delete(userProfiles).where(eq(userProfiles.id, user.id))
  const session = await getUserSession(event)
  await replaceUserSession(event, {
    loggedInAt: session.loggedInAt,
    user: { id: user.id, name: process.env.ADMIN_LOGIN ?? 'Administrador', role: user.role },
  }, { maxAge: 86400 })
  return { ok: true }
})
