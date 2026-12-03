import { z } from '../../shared/validation'

const googleProfileSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(320),
  email_verified: z.literal(true),
  hd: z.string().min(1).optional(),
  name: z.string().trim().max(200).optional(),
  picture: z.string().max(2048).optional(),
})

export function parseGoogleProfile(value: unknown, fallbackName: string) {
  const profile = googleProfileSchema.parse(value)
  let avatarUrl: string | null = null
  if (profile.picture) {
    try {
      const url = new URL(profile.picture)
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port
        && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))) avatarUrl = url.href
    } catch { /* Sem foto válida do Google, a interface mostra as iniciais. */ }
  }
  const email = profile.email.toLowerCase()
  return {
    googleSubject: profile.sub,
    name: profile.name || fallbackName,
    email,
    avatarUrl,
    isEmailTrusted: email.endsWith('@gmail.com') || Boolean(profile.hd),
  }
}

export type GoogleProfile = ReturnType<typeof parseGoogleProfile>
