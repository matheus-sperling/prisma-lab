import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { getDatabase } from '../database'
import { invites } from '../database/schema'
import { canManageLab } from '../../shared/utils/access'

type SessionEvent = Parameters<typeof getUserSession>[0]

export const ADMIN_PROFILE_ID = 'admin:google'

export function isInviteActive(now: Date) {
  return and(isNull(invites.revokedAt), gt(invites.expiresAt, now))
}

export async function requireLabUser(event: SessionEvent) {
  const { user, secure } = await getUserSession(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Entre com o Google para acessar o laboratório.' })
  if (!secure?.googleSubject) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  if (user.role === 'admin') {
    if (user.id !== ADMIN_PROFILE_ID) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  } else {
    const [invite] = await getDatabase().select({ id: invites.id }).from(invites).where(and(
      eq(invites.id, user.id),
      eq(invites.googleSubject, secure.googleSubject),
      eq(invites.role, user.role),
      isInviteActive(new Date()),
    )).limit(1)
    if (!invite) throw createError({ statusCode: 401, statusMessage: 'O convite expirou ou foi revogado.' })
  }
  return user
}
export async function requireManager(event: SessionEvent) {
  const user = await requireLabUser(event)
  if (!canManageLab(user.role)) throw createError({ statusCode: 403, statusMessage: 'Seu acesso é somente de leitura.' })
  return user
}
