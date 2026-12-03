import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { getDatabase } from '../database'
import { invites } from '../database/schema'
import { canManageLab } from '../../shared/utils/access'
import type { LabRole } from '../../shared/types/api'

type SessionEvent = Parameters<typeof clearUserSession>[0]

export const ADMIN_PROFILE_ID = 'admin:google'
const LAB_ROLES: readonly unknown[] = ['admin', 'advisor', 'reviewer'] satisfies LabRole[]

export function isInviteActive(now: Date) {
  return and(isNull(invites.revokedAt), gt(invites.expiresAt, now))
}

export async function requireLabUser(event: SessionEvent) {
  const { user, secure } = await getUserSession(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Entre com o Google para acessar o laboratório.' })
  // Sessões gravadas com os campos antigos (antes dos nomes em inglês) não têm papel válido: saem e entram de novo.
  if (!LAB_ROLES.includes(user.role) || !secure?.googleSubject) {
    await clearUserSession(event)
    throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  }
  if (user.role === 'admin') {
    if (user.id !== ADMIN_PROFILE_ID) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  } else {
    const database = getDatabase()
    const [invite] = await database.select({ id: invites.id, name: invites.name }).from(invites).where(and(
      eq(invites.id, user.id),
      eq(invites.googleSubject, secure.googleSubject),
      eq(invites.role, user.role),
      isInviteActive(new Date()),
    )).limit(1)
    if (!invite) throw createError({ statusCode: 401, statusMessage: 'O convite expirou ou foi revogado.' })
    // A sessão guarda o nome da Conta do Google; convites antigos ainda podem ter um nome digitado à mão.
    if (user.name && user.name !== 'Conta do Google' && invite.name !== user.name) {
      await database.update(invites).set({ name: user.name }).where(eq(invites.id, invite.id))
    }
  }
  return user
}
export async function requireManager(event: SessionEvent) {
  const user = await requireLabUser(event)
  if (!canManageLab(user.role)) throw createError({ statusCode: 403, statusMessage: 'Seu acesso é somente de leitura.' })
  return user
}
