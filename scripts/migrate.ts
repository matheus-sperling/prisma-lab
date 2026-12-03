import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { Pool, neonConfig } from '@neondatabase/serverless'
import ws from 'ws'
import { createPresetStrategy } from '../shared/utils/strategy'

// Uso: `npm run db:migrate` aplica; `npm run db:migrate -- --dry-run` roda tudo, mostra as contagens e desfaz.
neonConfig.webSocketConstructor = ws
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL antes da migração.')
const isDryRun = process.argv.includes('--dry-run')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const MIGRATIONS = ['0001_schema.sql']
const COUNTED_TABLES = ['strategies', 'strategy_versions', 'experiments', 'positions', 'orders', 'fills', 'signals', 'backtests', 'snapshots', 'invites', 'user_profiles', 'audit_log']
try {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    for (const file of MIGRATIONS) await client.query(await readFile(new URL(`../server/database/migrations/${file}`, import.meta.url), 'utf8'))
    const strategyCount = await client.query('SELECT count(*) FROM strategies')
    if (Number(strategyCount.rows[0]?.count) === 0) {
      for (const preset of ['rsi', 'ema', 'macd', 'bollinger'] as const) {
        const definition = createPresetStrategy(preset), id = randomUUID()
        await client.query('INSERT INTO strategies (id, name, description) VALUES ($1, $2, $3)', [id, definition.name, definition.description])
        await client.query('INSERT INTO strategy_versions (id, strategy_id, version, definition) VALUES ($1, $2, 1, $3)', [randomUUID(), id, JSON.stringify(definition)])
      }
    }
    if (isDryRun) {
      for (const table of COUNTED_TABLES) console.log(`${table.padEnd(18)} ${String((await client.query(`SELECT count(*) FROM ${table}`)).rows[0]?.count ?? 0).padStart(7)}`)
      await client.query('ROLLBACK')
      console.log('Ensaio concluído: nada foi gravado.')
    } else {
      await client.query('COMMIT')
      console.log('Migração concluída: estrutura e quatro estratégias iniciais verificadas.')
    }
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
} finally { await pool.end() }
