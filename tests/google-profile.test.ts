import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseGoogleProfile } from '../server/utils/google-profile'

const profile = { sub: 'google-account-id', name: 'Matheus Exemplo', email: 'matheus@example.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/example' }

describe('Perfil recebido do Google', () => {
  it('importa apenas os dados do perfil, sem tokens ou permissões', () => {
    expect(parseGoogleProfile({ ...profile, access_token: 'private', role: 'viewer' }, 'matheus')).toEqual({
      googleSubject: profile.sub, name: profile.name, email: profile.email, avatarUrl: profile.picture,
    })
  })

  it('mantém o nome atual e a inicial quando os dados opcionais estão ausentes', () => {
    expect(parseGoogleProfile({ ...profile, name: ' ', picture: undefined }, 'matheus')).toMatchObject({ name: 'matheus', avatarUrl: null })
  })

  it.each([false, 'true', undefined])('rejeita email sem confirmação válida (%s)', email_verified => {
    expect(() => parseGoogleProfile({ ...profile, email_verified }, 'matheus')).toThrow()
  })

  it.each(['http://lh3.googleusercontent.com/a', 'https://googleusercontent.com.evil.example/a', 'https://example.com/a', 'https://user:password@lh3.googleusercontent.com/a', 'javascript:alert(1)', 'invalid'])('não usa fotos de URLs inválidas: %s', picture => {
    expect(parseGoogleProfile({ ...profile, picture }, 'matheus').avatarUrl).toBeNull()
  })
})

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(), getQuery: vi.fn(), sendRedirect: vi.fn(), deleteCookie: vi.fn(),
  insert: vi.fn(), values: vi.fn(), upsert: vi.fn(), session: vi.fn(), replaceSession: vi.fn(),
  oauth: vi.fn(), runtimeConfig: vi.fn(),
  select: vi.fn(), from: vi.fn(), where: vi.fn(), limit: vi.fn(), deleteProfile: vi.fn(), deleteWhere: vi.fn(),
}))

vi.mock('nuxt/server', () => ({
  defineEventHandler: (handler: unknown) => handler,
  getQuery: mocks.getQuery, sendRedirect: mocks.sendRedirect, deleteCookie: mocks.deleteCookie,
  useRuntimeConfig: mocks.runtimeConfig,
}))
vi.mock('../server/utils/auth', () => ({ requireAdmin: mocks.requireAdmin }))
vi.mock('../server/db', () => ({ getDb: () => ({ insert: mocks.insert, select: mocks.select, delete: mocks.deleteProfile }) }))

let callbacks: { onSuccess: (event: unknown, result: { user: unknown; tokens: unknown }) => Promise<unknown> }
vi.stubGlobal('defineOAuthGoogleEventHandler', (options: typeof callbacks) => { callbacks = options; return mocks.oauth })
vi.stubGlobal('useRuntimeConfig', mocks.runtimeConfig)
vi.stubGlobal('getUserSession', mocks.session)
vi.stubGlobal('replaceUserSession', mocks.replaceSession)
const { default: connectGoogle } = await import('../server/api/auth/google.get')
const { default: googleStatus } = await import('../server/api/auth/google/status.get')
const { default: disconnectProfile } = await import('../server/api/auth/profile.delete')
const { withSavedProfile } = await import('../server/utils/profile')

describe('Conexão do Google com o administrador atual', () => {
  const event = {} as Parameters<typeof connectGoogle>[0]
  const user = { id: 'admin:existing-id', name: 'matheus', role: 'admin' }

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.requireAdmin.mockResolvedValue(user)
    mocks.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: 'configured', clientSecret: 'private' } } })
    mocks.getQuery.mockReturnValue({})
    mocks.insert.mockReturnValue({ values: mocks.values })
    mocks.values.mockReturnValue({ onConflictDoUpdate: mocks.upsert })
    mocks.session.mockResolvedValue({ user, loggedInAt: '2026-11-05T12:00:00.000Z' })
    mocks.oauth.mockImplementation(event => callbacks.onSuccess(event, { user: profile, tokens: { access_token: 'private-token' } }))
    mocks.select.mockReturnValue({ from: mocks.from })
    mocks.from.mockReturnValue({ where: mocks.where })
    mocks.where.mockReturnValue({ limit: mocks.limit })
    mocks.deleteProfile.mockReturnValue({ where: mocks.deleteWhere })
  })

  it('exige uma sessão administrativa antes de iniciar o OAuth', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('Acesso negado'))
    await expect(connectGoogle(event)).rejects.toThrow('Acesso negado')
    expect(mocks.oauth).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
    await expect(googleStatus(event)).rejects.toThrow('Acesso negado')
  })

  it('salva o perfil e preserva o identificador, o papel e a data de login', async () => {
    await connectGoogle(event)
    expect(mocks.values).toHaveBeenCalledWith({ id: user.id, googleSubject: profile.sub, name: profile.name, email: profile.email, avatarUrl: profile.picture })
    expect(mocks.replaceSession).toHaveBeenCalledWith(event, {
      loggedInAt: '2026-11-05T12:00:00.000Z',
      user: { id: user.id, role: 'admin', name: profile.name, email: profile.email, avatarUrl: profile.picture, googleConnected: true },
    }, { maxAge: 86400 })
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/configuracoes?google=connected#perfil')
  })

  it('não altera o perfil se o Google não confirmar o email', async () => {
    mocks.oauth.mockImplementation(event => callbacks.onSuccess(event, { user: { ...profile, email_verified: false }, tokens: {} }))
    await connectGoogle(event)
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.replaceSession).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/configuracoes?google=error#perfil')
  })

  it('informa indisponibilidade sem iniciar o OAuth quando faltam credenciais', async () => {
    mocks.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: '', clientSecret: '' } } })
    await expect(googleStatus(event)).resolves.toEqual({ configured: false })
    await connectGoogle(event)
    expect(mocks.oauth).not.toHaveBeenCalled()
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/configuracoes?google=unavailable#perfil')
  })

  it('retorna ao perfil quando a pessoa cancela a autorização', async () => {
    mocks.getQuery.mockReturnValue({ error: 'access_denied' })
    await connectGoogle(event)
    expect(mocks.oauth).not.toHaveBeenCalled()
    expect(mocks.deleteCookie).toHaveBeenCalledWith(event, 'nuxt-auth-state', { path: '/' })
    expect(mocks.sendRedirect).toHaveBeenCalledWith(event, '/configuracoes?google=cancelled#perfil')
  })

  it('restaura o perfil salvo em um novo login e preserva contas sem perfil', async () => {
    const localUser = { ...user, role: 'admin' as const }
    mocks.limit.mockResolvedValueOnce([]).mockResolvedValueOnce([{ name: profile.name, email: profile.email, avatarUrl: profile.picture }])
    await expect(withSavedProfile(localUser)).resolves.toEqual(localUser)
    await expect(withSavedProfile(localUser)).resolves.toEqual({ ...localUser, name: profile.name, email: profile.email, avatarUrl: profile.picture, googleConnected: true })
  })

  it('remove o perfil salvo e os dados do Google da sessão ao desconectar', async () => {
    const previousLogin = process.env.ADMIN_LOGIN
    process.env.ADMIN_LOGIN = 'matheus'
    try {
      await expect(disconnectProfile(event)).resolves.toEqual({ ok: true })
      expect(mocks.deleteProfile).toHaveBeenCalledOnce()
      expect(mocks.deleteWhere).toHaveBeenCalledOnce()
      expect(mocks.replaceSession).toHaveBeenCalledWith(event, { loggedInAt: '2026-11-05T12:00:00.000Z', user }, { maxAge: 86400 })
    } finally {
      if (previousLogin === undefined) delete process.env.ADMIN_LOGIN
      else process.env.ADMIN_LOGIN = previousLogin
    }
  })
})
