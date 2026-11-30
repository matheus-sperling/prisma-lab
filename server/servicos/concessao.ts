import { randomUUID } from 'node:crypto'
import { sql, and, eq } from 'drizzle-orm'
import { obterBanco } from '../banco'
import { concessoes } from '../banco/esquema'
/** Executa `tarefa` só se nenhum outro processo tiver a concessão `chave` válida. Devolve null quando ela está ocupada. */
export async function comConcessao<T>(chave: string, tarefa: () => Promise<T>, segundos = 270): Promise<T | null> {
  const dono = randomUUID(), db = obterBanco()
  const resultado = await db.execute(sql`INSERT INTO concessoes (chave,dono,expira_em) VALUES (${chave},${dono},now()+${segundos}*interval '1 second') ON CONFLICT (chave) DO UPDATE SET dono=excluded.dono, expira_em=excluded.expira_em WHERE concessoes.expira_em < now() RETURNING dono`)
  if (!resultado.rows.length) return null
  try { return await tarefa() } finally { await db.delete(concessoes).where(and(eq(concessoes.chave, chave), eq(concessoes.dono, dono))) }
}
