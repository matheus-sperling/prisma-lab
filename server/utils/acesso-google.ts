import { and, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { obterBanco } from '../banco'
import { convites, perfisUsuario } from '../banco/esquema'
import { conviteAtivo, ID_PERFIL_ADMIN } from './autenticacao'
import type { PerfilGoogle } from './perfil-google'
import { gerarHashToken } from './segredos'

export async function autenticarAdminGoogle({ sujeitoGoogle, nome, email, urlAvatar, emailConfiavel }: PerfilGoogle) {
  const db = obterBanco()
  const buscarSujeito = async (id: string) => {
    const [perfil] = await db.select({ sujeito: perfisUsuario.sujeitoGoogle }).from(perfisUsuario).where(eq(perfisUsuario.id, id)).limit(1)
    return perfil?.sujeito
  }

  const sujeitoVinculado = await buscarSujeito(ID_PERFIL_ADMIN)
  if (sujeitoVinculado) {
    if (sujeitoGoogle !== sujeitoVinculado) return false
  } else {
    const emailAdmin = process.env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase()
    const hashLegado = process.env.ADMIN_PASSWORD_HASH
    const podeVincular = emailAdmin
      ? emailConfiavel && email === emailAdmin
      : Boolean(hashLegado && sujeitoGoogle === await buscarSujeito(`administrador:${gerarHashToken(hashLegado).slice(0, 16)}`))
    if (!podeVincular) return false
  }

  const detalhes = { nome: nome || 'Conta do Google', email, urlAvatar }
  const [salvo] = await db.insert(perfisUsuario).values({ id: ID_PERFIL_ADMIN, sujeitoGoogle, ...detalhes })
    .onConflictDoUpdate({
      target: perfisUsuario.id,
      set: { ...detalhes, atualizadoEm: new Date() },
      setWhere: eq(perfisUsuario.sujeitoGoogle, sujeitoGoogle),
    }).returning({ id: perfisUsuario.id })
  return Boolean(salvo)
}

const acessoConvite = { id: convites.id, papel: convites.papel, nome: convites.nome, expiraEm: convites.expiraEm }

export async function autenticarConviteGoogle(perfil: PerfilGoogle, hashConvite?: string) {
  const db = obterBanco()
  const agora = new Date()
  const nome = perfil.nome || null
  if (hashConvite) {
    const [convite] = await db.update(convites)
      .set({ sujeitoGoogle: perfil.sujeitoGoogle, email: perfil.email, nome, resgatadoEm: agora })
      .where(and(
        eq(convites.hashCodigo, hashConvite),
        conviteAtivo(agora),
        isNull(convites.resgatadoEm),
        isNull(convites.sujeitoGoogle),
        or(isNull(convites.email), eq(sql`lower(${convites.email})`, perfil.email)),
      )).returning(acessoConvite)
    return convite
  }

  const [convite] = await db.select(acessoConvite).from(convites)
    .where(and(eq(convites.sujeitoGoogle, perfil.sujeitoGoogle), conviteAtivo(agora)))
    .orderBy(desc(convites.resgatadoEm)).limit(1)
  // Mantém a lista de convites com o nome atual da Conta do Google.
  if (convite && nome && convite.nome !== nome) await db.update(convites).set({ nome }).where(eq(convites.id, convite.id))
  return convite
}
