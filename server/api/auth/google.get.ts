import { defineEventHandler, deleteCookie, getQuery, sendRedirect, useRuntimeConfig } from 'nuxt/server'
import { getDb } from '../../db'
import { userProfiles } from '../../db/schema'
import { requireAdmin } from '../../utils/auth'
import { parseGoogleProfile } from '../../utils/google-profile'

const google = defineOAuthGoogleEventHandler({
  config: { scope: ['openid', 'email', 'profile'], authorizationParams: { prompt: 'select_account' } },
  async onSuccess(event, { user: googleUser }) {
    const user = await requireAdmin(event)
    const profile = parseGoogleProfile(googleUser, user.name)
    await getDb().insert(userProfiles).values({ id: user.id, ...profile })
      .onConflictDoUpdate({ target: userProfiles.id, set: { ...profile, updatedAt: new Date() } })
    const session = await getUserSession(event)
    await replaceUserSession(event, {
      loggedInAt: session.loggedInAt,
      user: { id: user.id, role: user.role, name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl ?? undefined, googleConnected: true },
    }, { maxAge: 86400 })
    return sendRedirect(event, '/configuracoes?google=connected#perfil')
  },
  onError(event) { return sendRedirect(event, '/configuracoes?google=error#perfil') },
})

export default defineEventHandler(async event => {
  await requireAdmin(event)
  const { oauth } = useRuntimeConfig()
  if (!oauth.google.clientId || !oauth.google.clientSecret) return sendRedirect(event, '/configuracoes?google=unavailable#perfil')
  const { error } = getQuery(event)
  if (error) {
    deleteCookie(event, 'nuxt-auth-state', { path: '/' })
    return sendRedirect(event, `/configuracoes?google=${error === 'access_denied' ? 'cancelled' : 'error'}#perfil`)
  }
  try { return await google(event) }
  catch { return sendRedirect(event, '/configuracoes?google=error#perfil') }
})
