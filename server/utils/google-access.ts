import { and, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { invites, userProfiles } from '../db/schema'
import { activeInvite, ADMIN_PROFILE_ID } from './auth'
import type { GoogleProfile } from './google-profile'
import { hashToken } from './secrets'

export async function authenticateGoogleAdmin({ googleSubject, name, email, avatarUrl, authoritativeEmail }: GoogleProfile) {
  const db = getDb()
  const findSubject = async (id: string) => {
    const [profile] = await db.select({ subject: userProfiles.googleSubject }).from(userProfiles).where(eq(userProfiles.id, id)).limit(1)
    return profile?.subject
  }

  const boundSubject = await findSubject(ADMIN_PROFILE_ID)
  if (boundSubject) {
    if (googleSubject !== boundSubject) return false
  } else {
    const adminEmail = process.env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase()
    const legacyHash = process.env.ADMIN_PASSWORD_HASH
    const canBind = adminEmail
      ? authoritativeEmail && email === adminEmail
      : Boolean(legacyHash && googleSubject === await findSubject(`admin:${hashToken(legacyHash).slice(0, 16)}`))
    if (!canBind) return false
  }

  const details = { name: name || 'Conta do Google', email, avatarUrl }
  const [saved] = await db.insert(userProfiles).values({ id: ADMIN_PROFILE_ID, googleSubject, ...details })
    .onConflictDoUpdate({
      target: userProfiles.id,
      set: { ...details, updatedAt: new Date() },
      setWhere: eq(userProfiles.googleSubject, googleSubject),
    }).returning({ id: userProfiles.id })
  return Boolean(saved)
}

const inviteAccess = { id: invites.id, role: invites.role, name: invites.name, expiresAt: invites.expiresAt }

export async function authenticateGoogleInvite(profile: GoogleProfile, inviteHash?: string) {
  const db = getDb()
  const now = new Date()
  const name = profile.name || null
  if (inviteHash) {
    const [invite] = await db.update(invites)
      .set({ googleSubject: profile.googleSubject, email: profile.email, name, redeemedAt: now })
      .where(and(
        eq(invites.tokenHash, inviteHash),
        activeInvite(now),
        isNull(invites.redeemedAt),
        isNull(invites.googleSubject),
        or(isNull(invites.email), eq(sql`lower(${invites.email})`, profile.email)),
      )).returning(inviteAccess)
    return invite
  }

  const [invite] = await db.select(inviteAccess).from(invites)
    .where(and(eq(invites.googleSubject, profile.googleSubject), activeInvite(now)))
    .orderBy(desc(invites.redeemedAt)).limit(1)
  // Mantém a lista de convites com o nome atual da Conta do Google.
  if (invite && name && invite.name !== name) await db.update(invites).set({ name }).where(eq(invites.id, invite.id))
  return invite
}
