import { randomUUID } from 'node:crypto'
import { sql, and, eq } from 'drizzle-orm'
import { getDb } from '../db'
import { leases } from '../db/schema'
export async function withLease<T>(key: string, fn: () => Promise<T>, seconds = 270): Promise<T | null> {
  const owner = randomUUID(), db = getDb()
  const result = await db.execute(sql`INSERT INTO leases (key,owner,expires_at) VALUES (${key},${owner},now()+${seconds}*interval '1 second') ON CONFLICT (key) DO UPDATE SET owner=excluded.owner, expires_at=excluded.expires_at WHERE leases.expires_at < now() RETURNING owner`)
  if (!result.rows.length) return null
  try { return await fn() } finally { await db.delete(leases).where(and(eq(leases.key, key), eq(leases.owner, owner))) }
}
