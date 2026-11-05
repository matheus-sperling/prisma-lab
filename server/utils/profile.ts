import { eq } from 'drizzle-orm'
import type { User } from '#auth-utils'
import { getDb } from '../db'
import { userProfiles } from '../db/schema'

export async function withSavedProfile(user: User): Promise<User> {
  const [profile] = await getDb().select({ name: userProfiles.name, email: userProfiles.email, avatarUrl: userProfiles.avatarUrl })
    .from(userProfiles).where(eq(userProfiles.id, user.id)).limit(1)
  if (!profile) return user
  return { ...user, name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl ?? undefined, googleConnected: true }
}
