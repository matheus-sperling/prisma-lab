import { defineEventHandler, deleteCookie, getCookie, getQuery, sendRedirect, setCookie, useRuntimeConfig } from 'nuxt/server'
import { ID_PERFIL_ADMIN } from '../../utils/autenticacao'
import { autenticarAdminGoogle, autenticarConviteGoogle } from '../../utils/acesso-google'
import { lerPerfilGoogle } from '../../utils/perfil-google'
import { gerarHashToken } from '../../utils/segredos'

const cookieConvite = 'prisma-convite-google'
const caminhoCookie = { path: '/api/auth/google' }

const google = defineOAuthGoogleEventHandler({
  config: { scope: ['openid', 'email', 'profile'], authorizationParams: { prompt: 'select_account' } },
  async onSuccess(event, { user: usuarioGoogle }) {
    const hashConvite = getCookie(event, cookieConvite)
    if (hashConvite) deleteCookie(event, cookieConvite, caminhoCookie)

    const perfil = lerPerfilGoogle(usuarioGoogle, '')
    const ehAdmin = await autenticarAdminGoogle(perfil)
    const convite = ehAdmin ? undefined : await autenticarConviteGoogle(perfil, hashConvite)
    if (!ehAdmin && !convite) return sendRedirect(event, hashConvite ? '/entrar?google=convite' : '/entrar?google=negada')

    const duracao = convite ? Math.min(7 * 86400, Math.ceil((convite.expiraEm.getTime() - Date.now()) / 1000)) : 86400
    if (duracao <= 0) return sendRedirect(event, '/entrar?google=convite')
    await replaceUserSession(event, {
      entrouEm: new Date().toISOString(),
      secure: { sujeitoGoogle: perfil.sujeitoGoogle },
      user: {
        id: convite?.id ?? ID_PERFIL_ADMIN,
        papel: convite?.papel ?? 'administrador',
        nome: perfil.nome || 'Conta do Google',
        email: perfil.email,
        urlAvatar: perfil.urlAvatar ?? undefined,
      },
    }, { maxAge: duracao })
    return sendRedirect(event, '/')
  },
  onError(event) {
    deleteCookie(event, cookieConvite, caminhoCookie)
    return sendRedirect(event, '/entrar?google=erro')
  },
})

export default defineEventHandler(async event => {
  const { oauth } = useRuntimeConfig()
  if (!oauth.google.clientId || !oauth.google.clientSecret) return sendRedirect(event, '/entrar?google=indisponivel')
  // `code` e `error` são parâmetros do OAuth do Google; `convite` vem da página /convite.
  const { code: codigo, error: erro, convite } = getQuery(event)
  if (erro) {
    deleteCookie(event, 'nuxt-auth-state', { path: '/' })
    deleteCookie(event, cookieConvite, caminhoCookie)
    return sendRedirect(event, `/entrar?google=${erro === 'access_denied' ? 'cancelada' : 'erro'}`)
  }
  if (!codigo) {
    if (convite === undefined) deleteCookie(event, cookieConvite, caminhoCookie)
    else {
      if (typeof convite !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(convite)) return sendRedirect(event, '/entrar?google=convite')
      setCookie(event, cookieConvite, gerarHashToken(convite), {
        ...caminhoCookie, httpOnly: true, secure: process.env.NODE_ENV !== 'development', sameSite: 'lax', maxAge: 600,
      })
    }
  }
  try { return await google(event) }
  catch {
    deleteCookie(event, cookieConvite, caminhoCookie)
    return sendRedirect(event, '/entrar?google=erro')
  }
})
