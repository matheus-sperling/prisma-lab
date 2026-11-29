import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { getDb } from '../db'
import { invites } from '../db/schema'
import { canManageLab } from '../../shared/utils/access'

type SessionEvent = Parameters<typeof getUserSession>[0]

export const ADMIN_PROFILE_ID = 'admin:google'

export function activeInvite(now: Date) {
  return and(isNull(invites.revokedAt), gt(invites.expiresAt, now))
}

export async function requireLabUser(event: SessionEvent) {
  const { user, secure } = await getUserSession(event)
  if (!user || !secure?.googleSubject) throw createError({ statusCode: 401, statusMessage: 'Entre com o Google para acessar o laboratório.' })
  if (user.role === 'admin') {
    if (user.id !== ADMIN_PROFILE_ID) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  } else {
    const db = getDb()
    const [invite] = await db.select({ id: invites.id, name: invites.name }).from(invites).where(and(
      eq(invites.id, user.id),
      eq(invites.googleSubject, secure.googleSubject),
      eq(invites.role, user.role),
      activeInvite(new Date()),
    )).limit(1)
    if (!invite) throw createError({ statusCode: 401, statusMessage: 'O convite expirou ou foi revogado.' })
    // A sessão guarda o nome da Conta do Google; convites antigos ainda podem ter um nome digitado à mão.
    if (user.name && user.name !== 'Conta do Google' && invite.name !== user.name) {
      await db.update(invites).set({ name: user.name }).where(eq(invites.id, invite.id))
    }
  }
  return user
}
export async function requireManager(event: SessionEvent) {
  const user = await requireLabUser(event)
  if (!canManageLab(user.role)) throw createError({ statusCode: 403, statusMessage: 'Seu acesso é somente de leitura.' })
  return user
}
