import { randomUUID } from 'node:crypto'
import { sql, and, eq } from 'drizzle-orm'
import { getDatabase } from '../database'
import { leases } from '../database/schema'
/** Executa `tarefa` só se nenhum outro processo tiver a concessão `chave` válida. Devolve null quando ela está ocupada. */
export async function withLease<T>(key: string, task: () => Promise<T>, seconds = 270): Promise<T | null> {
  const owner = randomUUID(), database = getDatabase()
  const result = await database.execute(sql`INSERT INTO leases (key,owner,expires_at) VALUES (${key},${owner},now()+${seconds}*interval '1 second') ON CONFLICT (key) DO UPDATE SET owner=excluded.owner, expires_at=excluded.expires_at WHERE leases.expires_at < now() RETURNING owner`)
  if (!result.rows.length) return null
  try { return await task() } finally { await database.delete(leases).where(and(eq(leases.key, key), eq(leases.owner, owner))) }
}
