import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import * as schema from './schema'

neonConfig.webSocketConstructor = ws
let database: ReturnType<typeof createDatabase> | undefined
function createDatabase() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.')
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 15000 })
  pool.on('error', () => { /* Cada requisição mostra o próprio erro de conexão, sem expor credenciais. */ })
  return drizzle({ client: pool, schema })
}
export function getDatabase() { return database ??= createDatabase() }
export type Database = ReturnType<typeof getDatabase>
