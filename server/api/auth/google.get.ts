import { defineEventHandler, deleteCookie, getCookie, getQuery, sendRedirect, setCookie, useRuntimeConfig } from 'nuxt/server'
import { ADMIN_PROFILE_ID } from '../../utils/auth'
import { authenticateGoogleAdmin, authenticateGoogleInvite } from '../../utils/google-access'
import { parseGoogleProfile } from '../../utils/google-profile'
import { hashToken } from '../../utils/secrets'

const inviteCookie = 'prisma-google-invite'
const cookiePath = { path: '/api/auth/google' }

const google = defineOAuthGoogleEventHandler({
  config: { scope: ['openid', 'email', 'profile'], authorizationParams: { prompt: 'select_account' } },
  async onSuccess(event, { user: googleUser }) {
    const inviteHash = getCookie(event, inviteCookie)
    if (inviteHash) deleteCookie(event, inviteCookie, cookiePath)

    const profile = parseGoogleProfile(googleUser, '')
    const isAdmin = await authenticateGoogleAdmin(profile)
    const invite = isAdmin ? undefined : await authenticateGoogleInvite(profile, inviteHash)
    if (!isAdmin && !invite) return sendRedirect(event, inviteHash ? '/login?google=invite' : '/login?google=denied')

    const maxAge = invite ? Math.min(7 * 86400, Math.ceil((invite.expiresAt.getTime() - Date.now()) / 1000)) : 86400
    if (maxAge <= 0) return sendRedirect(event, '/login?google=invite')
    await replaceUserSession(event, {
      loggedInAt: new Date().toISOString(),
      secure: { googleSubject: profile.googleSubject },
      user: {
        id: invite?.id ?? ADMIN_PROFILE_ID,
        role: invite?.role ?? 'admin',
        // O nome mostrado é sempre o da Conta do Google; o do convite só cobre contas sem nome.
        name: profile.name || invite?.name || 'Conta do Google',
        email: profile.email,
        avatarUrl: profile.avatarUrl ?? undefined,
      },
    }, { maxAge })
    return sendRedirect(event, '/')
  },
  onError(event) {
    deleteCookie(event, inviteCookie, cookiePath)
    return sendRedirect(event, '/login?google=error')
  },
})

export default defineEventHandler(async event => {
  const { oauth } = useRuntimeConfig()
  if (!oauth.google.clientId || !oauth.google.clientSecret) return sendRedirect(event, '/login?google=unavailable')
  const { code, error, invite } = getQuery(event)
  if (error) {
    deleteCookie(event, 'nuxt-auth-state', { path: '/' })
    deleteCookie(event, inviteCookie, cookiePath)
    return sendRedirect(event, `/login?google=${error === 'access_denied' ? 'cancelled' : 'error'}`)
  }
  if (!code) {
    if (invite === undefined) deleteCookie(event, inviteCookie, cookiePath)
    else {
      if (typeof invite !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invite)) return sendRedirect(event, '/login?google=invite')
      setCookie(event, inviteCookie, hashToken(invite), {
        ...cookiePath, httpOnly: true, secure: process.env.NODE_ENV !== 'development', sameSite: 'lax', maxAge: 600,
      })
    }
  }
  try { return await google(event) }
  catch {
    deleteCookie(event, inviteCookie, cookiePath)
    return sendRedirect(event, '/login?google=error')
  }
})
