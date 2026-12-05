import { defineEventHandler, deleteCookie, getCookie, getQuery, sendRedirect, setCookie, useRuntimeConfig } from 'nuxt/server'
import { ADMIN_PROFILE_ID } from '../../utils/auth'
import { authenticateGoogleAdmin, authenticateGoogleInvite } from '../../utils/google-access'
import { parseGoogleProfile } from '../../utils/google-profile'
import { hashToken } from '../../utils/secrets'

const INVITE_COOKIE = 'prisma-google-invite'
const COOKIE_PATH = { path: '/api/auth/google' }

const google = defineOAuthGoogleEventHandler({
  config: { scope: ['openid', 'email', 'profile'], authorizationParams: { prompt: 'select_account' } },
  async onSuccess(event, { user: googleUser }) {
    const inviteHash = getCookie(event, INVITE_COOKIE)
    if (inviteHash) deleteCookie(event, INVITE_COOKIE, COOKIE_PATH)

    const profile = parseGoogleProfile(googleUser, '')
    const isAdmin = await authenticateGoogleAdmin(profile)
    const invite = isAdmin ? undefined : await authenticateGoogleInvite(profile, inviteHash)
    if (!isAdmin && !invite) return sendRedirect(event, inviteHash ? '/entrar?google=convite' : '/entrar?google=negada')

    const duration = invite ? Math.min(7 * 86400, Math.ceil((invite.expiresAt.getTime() - Date.now()) / 1000)) : 86400
    if (duration <= 0) return sendRedirect(event, '/entrar?google=convite')
    await replaceUserSession(event, {
      signedInAt: new Date().toISOString(),
      secure: { googleSubject: profile.googleSubject },
      user: {
        id: invite?.id ?? ADMIN_PROFILE_ID,
        role: invite?.role ?? 'admin',
        name: profile.name || 'Conta do Google',
        email: profile.email,
        avatarUrl: profile.avatarUrl ?? undefined,
      },
    }, { maxAge: duration })
    return sendRedirect(event, '/painel')
  },
  onError(event) {
    deleteCookie(event, INVITE_COOKIE, COOKIE_PATH)
    return sendRedirect(event, '/entrar?google=erro')
  },
})

export default defineEventHandler(async event => {
  const { oauth } = useRuntimeConfig()
  if (!oauth.google.clientId || !oauth.google.clientSecret) return sendRedirect(event, '/entrar?google=indisponivel')
  // `code` e `error` são parâmetros do OAuth do Google; `convite` vem da página /convite.
  const { code, error, invite } = getQuery(event)
  if (error) {
    deleteCookie(event, 'nuxt-auth-state', { path: '/' })
    deleteCookie(event, INVITE_COOKIE, COOKIE_PATH)
    return sendRedirect(event, `/entrar?google=${error === 'access_denied' ? 'cancelada' : 'erro'}`)
  }
  if (!code) {
    if (invite === undefined) deleteCookie(event, INVITE_COOKIE, COOKIE_PATH)
    else {
      if (typeof invite !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invite)) return sendRedirect(event, '/entrar?google=convite')
      setCookie(event, INVITE_COOKIE, hashToken(invite), {
        ...COOKIE_PATH, httpOnly: true, secure: process.env.NODE_ENV !== 'development', sameSite: 'lax', maxAge: 600,
      })
    }
  }
  try { return await google(event) }
  catch {
    deleteCookie(event, INVITE_COOKIE, COOKIE_PATH)
    return sendRedirect(event, '/entrar?google=erro')
  }
})
