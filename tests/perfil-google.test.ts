import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lerPerfilGoogle } from '../server/utils/perfil-google'
import { gerarHashToken } from '../server/utils/segredos'

const perfil = { sub: 'id-conta-google', name: 'Matheus Exemplo', email: 'matheus@example.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/example' }

describe('Perfil recebido do Google', () => {
  it('usa somente os dados do perfil e normaliza o e-mail', () => {
    expect(lerPerfilGoogle({ ...perfil, email: 'MATHEUS@example.com', access_token: 'private', role: 'avaliador' }, 'matheus')).toEqual({
      sujeitoGoogle: perfil.sub, nome: perfil.name, email: perfil.email, urlAvatar: perfil.picture, emailConfiavel: false,
    })
  })

  it('reconhece os endereços do Gmail e do Google Workspace para o primeiro acesso administrativo', () => {
    expect(lerPerfilGoogle({ ...perfil, email: 'admin@gmail.com' }, 'matheus').emailConfiavel).toBe(true)
    expect(lerPerfilGoogle({ ...perfil, hd: 'example.com' }, 'matheus').emailConfiavel).toBe(true)
  })

  it('mantém o nome de exibição e a inicial quando os dados opcionais estão ausentes', () => {
    expect(lerPerfilGoogle({ ...perfil, name: ' ', picture: undefined }, 'matheus')).toMatchObject({ nome: 'matheus', urlAvatar: null })
  })

  it.each([false, 'true', undefined])('rejeita e-mail sem confirmação válida (%s)', email_verified => {
    expect(() => lerPerfilGoogle({ ...perfil, email_verified }, 'matheus')).toThrow()
  })

  it.each(['http://lh3.googleusercontent.com/a', 'https://googleusercontent.com.evil.example/a', 'https://example.com/a', 'https://user:password@lh3.googleusercontent.com/a', 'javascript:alert(1)', 'invalid'])('ignora fotos de URLs inválidas (%s)', picture => {
    expect(lerPerfilGoogle({ ...perfil, picture }, 'matheus').urlAvatar).toBeNull()
  })
})

const simulados = vi.hoisted(() => ({
  getQuery: vi.fn(), sendRedirect: vi.fn(), getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(),
  substituirSessao: vi.fn(), oauth: vi.fn(), runtimeConfig: vi.fn(), administrador: vi.fn(), convite: vi.fn(),
}))

vi.mock('nuxt/server', () => ({
  defineEventHandler: (manipulador: unknown) => manipulador,
  getQuery: simulados.getQuery, sendRedirect: simulados.sendRedirect, getCookie: simulados.getCookie,
  setCookie: simulados.setCookie, deleteCookie: simulados.deleteCookie, useRuntimeConfig: simulados.runtimeConfig,
}))
vi.mock('../server/utils/autenticacao', () => ({ ID_PERFIL_ADMIN: 'administrador:google' }))
vi.mock('../server/utils/acesso-google', () => ({ autenticarAdminGoogle: simulados.administrador, autenticarConviteGoogle: simulados.convite }))

let retornos: { onSuccess: (evento: unknown, resultado: { user: unknown; tokens: unknown }) => Promise<unknown> }
vi.stubGlobal('defineOAuthGoogleEventHandler', (opcoes: typeof retornos) => { retornos = opcoes; return simulados.oauth })
vi.stubGlobal('replaceUserSession', simulados.substituirSessao)
const { default: entrarComGoogle } = await import('../server/api/auth/google.get')

describe('Entrada no laboratório pelo Google', () => {
  const evento = {} as Parameters<typeof entrarComGoogle>[0]
  const perfilLido = { sujeitoGoogle: perfil.sub, email: perfil.email, nome: perfil.name, urlAvatar: perfil.picture, emailConfiavel: false }

  beforeEach(() => {
    vi.resetAllMocks()
    simulados.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: 'configured', clientSecret: 'private' } } })
    simulados.getQuery.mockReturnValue({ code: 'google-code' })
    simulados.oauth.mockImplementation(evento => retornos.onSuccess(evento, { user: perfil, tokens: { access_token: 'private-token' } }))
  })

  it('inicia a entrada e guarda apenas o hash do convite durante o redirecionamento', async () => {
    const codigo = 'a'.repeat(43)
    simulados.getQuery.mockReturnValue({ convite: codigo })
    simulados.oauth.mockReturnValue('redirect')
    await entrarComGoogle(evento)
    expect(simulados.setCookie).toHaveBeenCalledWith(evento, 'prisma-convite-google', gerarHashToken(codigo), expect.objectContaining({
      path: '/api/auth/google', httpOnly: true, sameSite: 'lax', maxAge: 600,
    }))
    expect(simulados.oauth).toHaveBeenCalledOnce()
    expect(simulados.substituirSessao).not.toHaveBeenCalled()
  })

  it('abre a sessão administrativa apenas após autorização do perfil', async () => {
    simulados.administrador.mockResolvedValue(true)
    await entrarComGoogle(evento)
    expect(simulados.administrador).toHaveBeenCalledWith(perfilLido)
    expect(simulados.convite).not.toHaveBeenCalled()
    expect(simulados.substituirSessao).toHaveBeenCalledWith(evento, {
      entrouEm: expect.any(String),
      secure: { sujeitoGoogle: perfil.sub },
      user: { id: 'administrador:google', papel: 'administrador', nome: perfil.name, email: perfil.email, urlAvatar: perfil.picture },
    }, { maxAge: 86400 })
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/')
  })

  it('abre uma sessão de orientador limitada à validade do convite', async () => {
    const expiraEm = new Date(Date.now() + 3600_000)
    simulados.getCookie.mockReturnValue('hash-convite')
    simulados.convite.mockResolvedValue({ id: 'id-convite', papel: 'orientador', nome: 'Professora', expiraEm })
    await entrarComGoogle(evento)
    expect(simulados.convite).toHaveBeenCalledWith(perfilLido, 'hash-convite')
    expect(simulados.deleteCookie).toHaveBeenCalledWith(evento, 'prisma-convite-google', { path: '/api/auth/google' })
    expect(simulados.substituirSessao).toHaveBeenCalledWith(evento, expect.objectContaining({
      user: { id: 'id-convite', papel: 'orientador', nome: perfil.name, email: perfil.email, urlAvatar: perfil.picture },
      secure: { sujeitoGoogle: perfil.sub },
    }), { maxAge: 3600 })
  })

  it('usa um nome genérico quando a Conta do Google não tem nome', async () => {
    simulados.oauth.mockImplementation(evento => retornos.onSuccess(evento, { user: { ...perfil, name: undefined }, tokens: {} }))
    simulados.convite.mockResolvedValue({ id: 'id-convite', papel: 'orientador', nome: null, expiraEm: new Date(Date.now() + 3600_000) })
    await entrarComGoogle(evento)
    expect(simulados.substituirSessao).toHaveBeenCalledWith(evento, expect.objectContaining({
      user: expect.objectContaining({ nome: 'Conta do Google' }),
    }), { maxAge: 3600 })
  })

  it('recusa uma conta verificada sem autorização', async () => {
    await entrarComGoogle(evento)
    expect(simulados.convite).toHaveBeenCalledWith(perfilLido, undefined)
    expect(simulados.substituirSessao).not.toHaveBeenCalled()
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/entrar?google=negada')
  })

  it('mantém a sessão fechada quando a conta do convite diverge', async () => {
    simulados.getCookie.mockReturnValue('hash-convite')
    await entrarComGoogle(evento)
    expect(simulados.convite).toHaveBeenCalledWith(perfilLido, 'hash-convite')
    expect(simulados.substituirSessao).not.toHaveBeenCalled()
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/entrar?google=convite')
  })

  it('recusa um perfil de e-mail sem confirmação', async () => {
    simulados.oauth.mockImplementation(evento => retornos.onSuccess(evento, { user: { ...perfil, email_verified: false }, tokens: {} }))
    await entrarComGoogle(evento)
    expect(simulados.administrador).not.toHaveBeenCalled()
    expect(simulados.substituirSessao).not.toHaveBeenCalled()
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/entrar?google=erro')
  })

  it('informa indisponibilidade quando faltam credenciais OAuth', async () => {
    simulados.runtimeConfig.mockReturnValue({ oauth: { google: { clientId: '', clientSecret: '' } } })
    await entrarComGoogle(evento)
    expect(simulados.oauth).not.toHaveBeenCalled()
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/entrar?google=indisponivel')
  })

  it('descarta a autorização pendente quando a pessoa cancela', async () => {
    simulados.getQuery.mockReturnValue({ error: 'access_denied' })
    await entrarComGoogle(evento)
    expect(simulados.oauth).not.toHaveBeenCalled()
    expect(simulados.deleteCookie).toHaveBeenCalledWith(evento, 'nuxt-auth-state', { path: '/' })
    expect(simulados.deleteCookie).toHaveBeenCalledWith(evento, 'prisma-convite-google', { path: '/api/auth/google' })
    expect(simulados.sendRedirect).toHaveBeenCalledWith(evento, '/entrar?google=cancelada')
  })
})
