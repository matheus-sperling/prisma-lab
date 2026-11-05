import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { getDb } from '../db'
import { invites } from '../db/schema'
import { hashToken } from './password'

type SessionEvent = Parameters<typeof getUserSession>[0]

export async function requireLabUser(event: SessionEvent) {
  const session = await getUserSession(event)
  const user = session.user
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Entre para acessar o laboratório.' })
  if (user.role === 'admin') {
    const expected = `admin:${hashToken(process.env.ADMIN_PASSWORD_HASH ?? '').slice(0, 16)}`
    if (user.id !== expected) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  } else {
    const [invite] = await getDb().select({ id: invites.id }).from(invites).where(and(eq(invites.id, user.id), isNull(invites.revokedAt), gt(invites.expiresAt, new Date()))).limit(1)
    if (!invite) throw createError({ statusCode: 401, statusMessage: 'O convite expirou ou foi revogado.' })
  }
  return user
}
export async function requireAdmin(event: SessionEvent) {
  const user = await requireLabUser(event)
  if (user.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Este controle é exclusivo do administrador.' })
  return user
}
