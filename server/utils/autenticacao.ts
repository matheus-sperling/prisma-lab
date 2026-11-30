import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import { obterBanco } from '../banco'
import { convites } from '../banco/esquema'
import { podeGerenciarLab } from '../../shared/utils/acesso'

type EventoSessao = Parameters<typeof getUserSession>[0]

export const ID_PERFIL_ADMIN = 'administrador:google'

export function conviteAtivo(agora: Date) {
  return and(isNull(convites.revogadoEm), gt(convites.expiraEm, agora))
}

export async function exigirUsuarioLab(event: EventoSessao) {
  const { user: usuario, secure: seguro } = await getUserSession(event)
  if (!usuario || !seguro?.sujeitoGoogle) throw createError({ statusCode: 401, statusMessage: 'Entre com o Google para acessar o laboratório.' })
  if (usuario.papel === 'administrador') {
    if (usuario.id !== ID_PERFIL_ADMIN) throw createError({ statusCode: 401, statusMessage: 'Sua sessão expirou.' })
  } else {
    const db = obterBanco()
    const [convite] = await db.select({ id: convites.id, nome: convites.nome }).from(convites).where(and(
      eq(convites.id, usuario.id),
      eq(convites.sujeitoGoogle, seguro.sujeitoGoogle),
      eq(convites.papel, usuario.papel),
      conviteAtivo(new Date()),
    )).limit(1)
    if (!convite) throw createError({ statusCode: 401, statusMessage: 'O convite expirou ou foi revogado.' })
    // A sessão guarda o nome da Conta do Google; convites antigos ainda podem ter um nome digitado à mão.
    if (usuario.nome && usuario.nome !== 'Conta do Google' && convite.nome !== usuario.nome) {
      await db.update(convites).set({ nome: usuario.nome }).where(eq(convites.id, convite.id))
    }
  }
  return usuario
}
export async function exigirGestor(event: EventoSessao) {
  const usuario = await exigirUsuarioLab(event)
  if (!podeGerenciarLab(usuario.papel)) throw createError({ statusCode: 403, statusMessage: 'Seu acesso é somente de leitura.' })
  return usuario
}
