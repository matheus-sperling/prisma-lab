import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseGoogleProfile } from '../server/utils/google-profile'
import { hashToken } from '../server/utils/secrets'

const profile = { sub: 'google-account-id', name: 'Matheus Exemplo', email: 'matheus@example.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/example' }

describe('Perfil recebido do Google', () => {
  it('usa somente os dados do perfil e normaliza o e-mail', () => {
    expect(parseGoogleProfile({ ...profile, email: 'MATHEUS@example.com', access_token: 'private', role: 'reviewer' }, 'matheus')).toEqual({
      googleSubject: profile.sub, name: profile.name, email: profile.email, avatarUrl: profile.picture, isEmailTrusted: false,
    })
  })

  it('reconhece os endereços do Gmail e do Google Workspace para o primeiro acesso administrativo', () => {
    expect(parseGoogleProfile({ ...profile, email: 'admin@gmail.com' }, 'matheus').isEmailTrusted).toBe(true)
    expect(parseGoogleProfile({ ...profile, hd: 'example.com' }, 'matheus').isEmailTrusted).toBe(true)
  })

  it('mantém o nome de exibição e a inicial quando os dados opcionais estão ausentes', () => {
    expect(parseGoogleProfile({ ...profile, name: ' ', picture: undefined }, 'matheus')).toMatchObject({ name: 'matheus', avatarUrl: null })
  })

  it.each([false, 'true', undefined])('rejeita e-mail sem confirmação válida (%s)', email_verified => {
    expect(() => parseGoogleProfile({ ...profile, email_verified }, 'matheus')).toThrow()
  })

  it.each(['http://lh3.googleusercontent.com/a', 'https://googleusercontent.com.evil.example/a', 'https://example.com/a', 'https://user:password@lh3.googleusercontent.com/a', 'javascript:alert(1)', 'invalid'])('ignora fotos de URLs inválidas (%s)', picture => {
    expect(parseGoogleProfile({ ...profile, picture }, 'matheus').avatarUrl).toBeNull()
  })
})

const simulated = vi.hoisted(() => ({
  getQuery: vi.fn(), sendRedirect: vi.fn(), getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(),
  replaceUserSession: vi.fn(), oauth: vi.fn(), runtimeConfig: vi.fn(), admin: vi.fn(), invite: vi.fn(),
}))

vi.mock('nuxt/server', () => ({
  defineEventHandler: (handler: unknown) => handler,
  getQuery: simulated.getQuery, sendRedirect: simulated.sendRedirect, getCookie: simulated.getCookie,
  setCookie: simulated.setCookie, deleteCookie: simulated.deleteCookie, useRuntimeConfig: simulated.runtimeConfig,
}))
vi.mock('../server/utils/auth', () => ({ ADMIN_PROFILE_ID: 'admin:google' }))
vi.mock('../server/utils/google-access', () => ({ authenticateGoogleAdmin: simulated.admin, authenticateGoogleInvite: simulated.invite }))

let returns: { onSuccess: (event: unknown, result: { user: unknown; tokens: unknown }) => Promise<unknown> }
vi.stubGlobal('defineOAuthGoogleEventHandler', (options: typeof returns) => { returns = options; return simulated.oauth })
vi.stubGlobal('replaceUserSession', simulated.replaceUserSession)
const { default: signInWithGoogle } = await import('../server/api/auth/google.get')

describe('Entrada no laboratório pelo Google', () => {
  const event = {} as Parameters<typeof signInWithGoogle>[0]
  const parsedProfile = { googleSubject: profile.sub, email: profile.email, name: profile.name, avatarUrl: profile.picture, isEmailTrusted: false }

  beforeEach(() => {
    vi.resetAllMocks()
    simulated.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: 'configured', clientSecret: 'private' } } })
    simulated.getQuery.mockReturnValue({ code: 'google-code' })
    simulated.oauth.mockImplementation(event => returns.onSuccess(event, { user: profile, tokens: { access_token: 'private-token' } }))
  })

  it('inicia a entrada e guarda apenas o hash do convite durante o redirecionamento', async () => {
    const code = 'a'.repeat(43)
    simulated.getQuery.mockReturnValue({ invite: code })
    simulated.oauth.mockReturnValue('redirect')
    await signInWithGoogle(event)
    expect(simulated.setCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', hashToken(code), expect.objectContaining({
      path: '/api/auth/google', httpOnly: true, sameSite: 'lax', maxAge: 600,
    }))
    expect(simulated.oauth).toHaveBeenCalledOnce()
    expect(simulated.replaceUserSession).not.toHaveBeenCalled()
  })

  it('abre a sessão administrativa apenas após autorização do perfil', async () => {
    simulated.admin.mockResolvedValue(true)
    await signInWithGoogle(event)
    expect(simulated.admin).toHaveBeenCalledWith(parsedProfile)
    expect(simulated.invite).not.toHaveBeenCalled()
    expect(simulated.replaceUserSession).toHaveBeenCalledWith(event, {
      signedInAt: expect.any(String),
      secure: { googleSubject: profile.sub },
      user: { id: 'admin:google', role: 'admin', name: profile.name, email: profile.email, avatarUrl: profile.picture },
    }, { maxAge: 86400 })
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/painel')
  })

  it('abre uma sessão de orientador limitada à validade do convite', async () => {
    const expiresAt = new Date(Date.now() + 3600_000)
    simulated.getCookie.mockReturnValue('invite-hash')
    simulated.invite.mockResolvedValue({ id: 'invite-id', role: 'advisor', name: 'Professora', expiresAt })
    await signInWithGoogle(event)
    expect(simulated.invite).toHaveBeenCalledWith(parsedProfile, 'invite-hash')
    expect(simulated.deleteCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', { path: '/api/auth/google' })
    expect(simulated.replaceUserSession).toHaveBeenCalledWith(event, expect.objectContaining({
      user: { id: 'invite-id', role: 'advisor', name: profile.name, email: profile.email, avatarUrl: profile.picture },
      secure: { googleSubject: profile.sub },
    }), { maxAge: 3600 })
  })

  it('usa um nome genérico quando a Conta do Google não tem nome', async () => {
    simulated.oauth.mockImplementation(event => returns.onSuccess(event, { user: { ...profile, name: undefined }, tokens: {} }))
    simulated.invite.mockResolvedValue({ id: 'invite-id', role: 'advisor', name: null, expiresAt: new Date(Date.now() + 3600_000) })
    await signInWithGoogle(event)
    expect(simulated.replaceUserSession).toHaveBeenCalledWith(event, expect.objectContaining({
      user: expect.objectContaining({ name: 'Conta do Google' }),
    }), { maxAge: 3600 })
  })

  it('recusa uma conta verificada sem autorização', async () => {
    await signInWithGoogle(event)
    expect(simulated.invite).toHaveBeenCalledWith(parsedProfile, undefined)
    expect(simulated.replaceUserSession).not.toHaveBeenCalled()
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/entrar?google=negada')
  })

  it('mantém a sessão fechada quando a conta do convite diverge', async () => {
    simulated.getCookie.mockReturnValue('invite-hash')
    await signInWithGoogle(event)
    expect(simulated.invite).toHaveBeenCalledWith(parsedProfile, 'invite-hash')
    expect(simulated.replaceUserSession).not.toHaveBeenCalled()
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/entrar?google=convite')
  })

  it('recusa um perfil de e-mail sem confirmação', async () => {
    simulated.oauth.mockImplementation(event => returns.onSuccess(event, { user: { ...profile, email_verified: false }, tokens: {} }))
    await signInWithGoogle(event)
    expect(simulated.admin).not.toHaveBeenCalled()
    expect(simulated.replaceUserSession).not.toHaveBeenCalled()
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/entrar?google=erro')
  })

  it('informa indisponibilidade quando faltam credenciais OAuth', async () => {
    simulated.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: '', clientSecret: '' } } })
    await signInWithGoogle(event)
    expect(simulated.oauth).not.toHaveBeenCalled()
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/entrar?google=indisponivel')
  })

  it('descarta a autorização pendente quando a pessoa cancela', async () => {
    simulated.getQuery.mockReturnValue({ error: 'access_denied' })
    await signInWithGoogle(event)
    expect(simulated.oauth).not.toHaveBeenCalled()
    expect(simulated.deleteCookie).toHaveBeenCalledWith(event, 'nuxt-auth-state', { path: '/' })
    expect(simulated.deleteCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', { path: '/api/auth/google' })
    expect(simulated.sendRedirect).toHaveBeenCalledWith(event, '/entrar?google=cancelada')
  })
})
