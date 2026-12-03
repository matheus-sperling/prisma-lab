import { and, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { getDatabase } from '../database'
import { invites, userProfiles } from '../database/schema'
import { isInviteActive, ADMIN_PROFILE_ID } from './auth'
import type { GoogleProfile } from './google-profile'
import { hashToken } from './secrets'

export async function authenticateGoogleAdmin({ googleSubject, name, email, avatarUrl, isEmailTrusted }: GoogleProfile) {
  const database = getDatabase()
  const getLinkedSubject = async (id: string) => {
    const [profile] = await database.select({ subject: userProfiles.googleSubject }).from(userProfiles).where(eq(userProfiles.id, id)).limit(1)
    return profile?.subject
  }

  const linkedSubject = await getLinkedSubject(ADMIN_PROFILE_ID)
  if (linkedSubject) {
    if (googleSubject !== linkedSubject) return false
  } else {
    const adminEmail = process.env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase()
    const legacyPasswordHash = process.env.ADMIN_PASSWORD_HASH
    const canLink = adminEmail
      ? isEmailTrusted && email === adminEmail
      : Boolean(legacyPasswordHash && googleSubject === await getLinkedSubject(`admin:${hashToken(legacyPasswordHash).slice(0, 16)}`))
    if (!canLink) return false
  }

  const details = { name: name || 'Conta do Google', email, avatarUrl }
  const [saved] = await database.insert(userProfiles).values({ id: ADMIN_PROFILE_ID, googleSubject, ...details })
    .onConflictDoUpdate({
      target: userProfiles.id,
      set: { ...details, updatedAt: new Date() },
      setWhere: eq(userProfiles.googleSubject, googleSubject),
    }).returning({ id: userProfiles.id })
  return Boolean(saved)
}

const inviteAccess = { id: invites.id, role: invites.role, name: invites.name, expiresAt: invites.expiresAt }

export async function authenticateGoogleInvite(profile: GoogleProfile, inviteHash?: string) {
  const database = getDatabase()
  const now = new Date()
  const name = profile.name || null
  if (inviteHash) {
    const [invite] = await database.update(invites)
      .set({ googleSubject: profile.googleSubject, email: profile.email, name, redeemedAt: now })
      .where(and(
        eq(invites.codeHash, inviteHash),
        isInviteActive(now),
        isNull(invites.redeemedAt),
        isNull(invites.googleSubject),
        or(isNull(invites.email), eq(sql`lower(${invites.email})`, profile.email)),
      )).returning(inviteAccess)
    return invite
  }

  const [invite] = await database.select(inviteAccess).from(invites)
    .where(and(eq(invites.googleSubject, profile.googleSubject), isInviteActive(now)))
    .orderBy(desc(invites.redeemedAt)).limit(1)
  // Mantém a lista de convites com o nome atual da Conta do Google.
  if (invite && name && invite.name !== name) await database.update(invites).set({ name }).where(eq(invites.id, invite.id))
  return invite
}
