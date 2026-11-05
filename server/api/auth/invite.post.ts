import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { getDb } from '../../db'
import { invites } from '../../db/schema'
import { hashToken } from '../../utils/password'
export default defineEventHandler(async event => {
  const { token } = z.object({ token: z.string().min(30).max(120) }).parse(await readBody(event))
  const [invite] = await getDb().update(invites).set({ redeemedAt: new Date() }).where(and(eq(invites.tokenHash, hashToken(token)), isNull(invites.revokedAt), isNull(invites.redeemedAt), gt(invites.expiresAt, new Date()))).returning()
  if (!invite) throw createError({ statusCode: 401, statusMessage: 'Convite inválido, utilizado ou expirado.' })
  await setUserSession(event, { user: { id: invite.id, name: invite.name, role: 'viewer' }, loggedInAt: new Date().toISOString() }, { maxAge: Math.min(7 * 86400, Math.floor((invite.expiresAt.getTime() - Date.now()) / 1000)) })
  return { ok: true }
})
