import { readFile } from 'node:fs/promises'
import { Pool, neonConfig } from '@neondatabase/serverless'
import ws from 'ws'
import { randomUUID } from 'node:crypto'
import { preset } from '../shared/utils/strategy'
neonConfig.webSocketConstructor = ws
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL antes da migration.')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
try {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(await readFile(new URL('../server/db/migrations/0001_lab.sql', import.meta.url), 'utf8'))
    await client.query(await readFile(new URL('../server/db/migrations/0002_user_profiles.sql', import.meta.url), 'utf8'))
    await client.query(await readFile(new URL('../server/db/migrations/0003_google_access.sql', import.meta.url), 'utf8'))
    await client.query(await readFile(new URL('../server/db/migrations/0004_invite_name_optional.sql', import.meta.url), 'utf8'))
    const count = await client.query('SELECT count(*) FROM strategies')
    if (Number(count.rows[0].count) === 0) {
      for (const kind of ['rsi', 'ema', 'macd', 'bollinger'] as const) {
        const definition = preset(kind), id = randomUUID()
        await client.query('INSERT INTO strategies (id,name,description) VALUES ($1,$2,$3)', [id, definition.name, definition.description])
        await client.query('INSERT INTO strategy_versions (id,strategy_id,version,definition) VALUES ($1,$2,1,$3)', [randomUUID(), id, JSON.stringify(definition)])
      }
    }
    await client.query('COMMIT')
    console.log('Migration concluída: estrutura e quatro estratégias iniciais verificadas.')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
} finally { await pool.end() }
