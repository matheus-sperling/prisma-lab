import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseGoogleProfile } from '../server/utils/google-profile'
import { hashToken } from '../server/utils/secrets'

const profile = { sub: 'google-account-id', name: 'Matheus Exemplo', email: 'matheus@example.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/example' }

describe('Perfil recebido do Google', () => {
  it('usa somente os dados do perfil e normaliza o e-mail', () => {
    expect(parseGoogleProfile({ ...profile, email: 'MATHEUS@example.com', access_token: 'private', role: 'viewer' }, 'matheus')).toEqual({
      googleSubject: profile.sub, name: profile.name, email: profile.email, avatarUrl: profile.picture, authoritativeEmail: false,
    })
  })

  it('reconhece os endereços do Gmail e do Google Workspace para o primeiro acesso administrativo', () => {
    expect(parseGoogleProfile({ ...profile, email: 'admin@gmail.com' }, 'matheus').authoritativeEmail).toBe(true)
    expect(parseGoogleProfile({ ...profile, hd: 'example.com' }, 'matheus').authoritativeEmail).toBe(true)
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

const mocks = vi.hoisted(() => ({
  getQuery: vi.fn(), sendRedirect: vi.fn(), getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(),
  replaceSession: vi.fn(), oauth: vi.fn(), runtimeConfig: vi.fn(), admin: vi.fn(), invite: vi.fn(),
}))

vi.mock('nuxt/server', () => ({
  defineEventHandler: (handler: unknown) => handler,
  getQuery: mocks.getQuery, sendRedirect: mocks.sendRedirect, getCookie: mocks.getCookie,
  setCookie: mocks.setCookie, deleteCookie: mocks.deleteCookie, useRuntimeConfig: mocks.runtimeConfig,
}))
vi.mock('../server/utils/auth', () => ({ ADMIN_PROFILE_ID: 'admin:google' }))
vi.mock('../server/utils/google-access', () => ({ authenticateGoogleAdmin: mocks.admin, authenticateGoogleInvite: mocks.invite }))

let callbacks: { onSuccess: (event: unknown, result: { user: unknown; tokens: unknown }) => Promise<unknown> }
vi.stubGlobal('defineOAuthGoogleEventHandler', (options: typeof callbacks) => { callbacks = options; return mocks.oauth })
vi.stubGlobal('replaceUserSession', mocks.replaceSession)
const { default: googleLogin } = await import('../server/api/auth/google.get')

describe('Entrada no laboratório pelo Google', () => {
  const event = {} as Parameters<typeof googleLogin>[0]
  const parsed = { googleSubject: profile.sub, email: profile.email, name: profile.name, avatarUrl: profile.picture, authoritativeEmail: false }

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: 'configured', clientSecret: 'private' } } })
    mocks.getQuery.mockReturnValue({ code: 'google-code' })
    mocks.oauth.mockImplementation(event => callbacks.onSuccess(event, { user: profile, tokens: { access_token: 'private-token' } }))
  })

  it('inicia a entrada e guarda apenas o hash do convite durante o redirecionamento', async () => {
    const token = 'a'.repeat(43)
    mocks.getQuery.mockReturnValue({ invite: token })
    mocks.oauth.mockReturnValue('redirect')
    await googleLogin(event)
    expect(mocks.setCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', hashToken(token), expect.objectContaining({
      path: '/api/auth/google', httpOnly: true, sameSite: 'lax', maxAge: 600,
    }))
    expect(mocks.oauth).toHaveBeenCalledOnce()
    expect(mocks.replaceSession).not.toHaveBeenCalled()
  })

  it('abre a sessão administrativa apenas após autorização do perfil', async () => {
    mocks.admin.mockResolvedValue(true)
    await googleLogin(event)
    expect(mocks.admin).toHaveBeenCalledWith(parsed)
    expect(mocks.invite).not.toHaveBeenCalled()
    expect(mocks.replaceSession).toHaveBeenCalledWith(event, {
      loggedInAt: expect.any(String),
      secure: { googleSubject: profile.sub },
      user: { id: 'admin:google', role: 'admin', name: profile.name, email: profile.email, avatarUrl: profile.picture },
    }, { maxAge: 86400 })
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/')
  })

  it('abre uma sessão de orientador limitada à validade do convite', async () => {
    const expiresAt = new Date(Date.now() + 3600_000)
    mocks.getCookie.mockReturnValue('invitation-hash')
    mocks.invite.mockResolvedValue({ id: 'invitation-id', role: 'advisor', name: 'Professora', expiresAt })
    await googleLogin(event)
    expect(mocks.invite).toHaveBeenCalledWith(parsed, 'invitation-hash')
    expect(mocks.deleteCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', { path: '/api/auth/google' })
    expect(mocks.replaceSession).toHaveBeenCalledWith(event, expect.objectContaining({
      user: { id: 'invitation-id', role: 'advisor', name: profile.name, email: profile.email, avatarUrl: profile.picture },
      secure: { googleSubject: profile.sub },
    }), { maxAge: 3600 })
  })

  it('usa o nome do convite só quando a Conta do Google não tem nome', async () => {
    mocks.oauth.mockImplementation(event => callbacks.onSuccess(event, { user: { ...profile, name: undefined }, tokens: {} }))
    mocks.invite.mockResolvedValue({ id: 'invitation-id', role: 'advisor', name: 'Professora', expiresAt: new Date(Date.now() + 3600_000) })
    await googleLogin(event)
    expect(mocks.replaceSession).toHaveBeenCalledWith(event, expect.objectContaining({
      user: expect.objectContaining({ name: 'Professora' }),
    }), { maxAge: 3600 })
  })

  it('recusa uma conta verificada sem autorização', async () => {
    await googleLogin(event)
    expect(mocks.invite).toHaveBeenCalledWith(parsed, undefined)
    expect(mocks.replaceSession).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/login?google=denied')
  })

  it('mantém a sessão fechada quando a conta do convite diverge', async () => {
    mocks.getCookie.mockReturnValue('invitation-hash')
    await googleLogin(event)
    expect(mocks.invite).toHaveBeenCalledWith(parsed, 'invitation-hash')
    expect(mocks.replaceSession).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/login?google=invite')
  })

  it('recusa um perfil de e-mail sem confirmação', async () => {
    mocks.oauth.mockImplementation(event => callbacks.onSuccess(event, { user: { ...profile, email_verified: false }, tokens: {} }))
    await googleLogin(event)
    expect(mocks.admin).not.toHaveBeenCalled()
    expect(mocks.replaceSession).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/login?google=error')
  })

  it('informa indisponibilidade quando faltam credenciais OAuth', async () => {
    mocks.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: '', clientSecret: '' } } })
    await googleLogin(event)
    expect(mocks.oauth).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/login?google=unavailable')
  })

  it('descarta a autorização pendente quando a pessoa cancela', async () => {
    mocks.getQuery.mockReturnValue({ error: 'access_denied' })
    await googleLogin(event)
    expect(mocks.oauth).not.toHaveBeenCalled()
    expect(mocks.deleteCookie).toHaveBeenCalledWith(event, 'nuxt-auth-state', { path: '/' })
    expect(mocks.deleteCookie).toHaveBeenCalledWith(event, 'prisma-google-invite', { path: '/api/auth/google' })
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/login?google=cancelled')
  })
})
