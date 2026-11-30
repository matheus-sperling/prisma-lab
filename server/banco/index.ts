import { Pool, neonConfig } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import ws from 'ws'
import * as schema from './esquema'

neonConfig.webSocketConstructor = ws
let banco: ReturnType<typeof criarBanco> | undefined
function criarBanco() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.')
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 15000 })
  pool.on('error', () => { /* Cada requisição mostra o próprio erro de conexão, sem expor credenciais. */ })
  return drizzle({ client: pool, schema })
}
export function obterBanco() { return banco ??= criarBanco() }
export type Banco = ReturnType<typeof obterBanco>
