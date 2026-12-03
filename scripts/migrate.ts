import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { Pool, neonConfig } from '@neondatabase/serverless'
import ws from 'ws'
import { createPresetStrategy } from '../shared/utils/strategy'
import { COPIED_TABLES, convertPortugueseDatabase, countPortugueseRows, dropPortugueseTables, hasPortugueseDatabase, preparePortugueseDatabase } from '../server/database/portuguese-schema'

// Uso: `npm run db:migrate` aplica; `npm run db:migrate -- --dry-run` roda tudo, mostra as contagens e desfaz.
neonConfig.webSocketConstructor = ws
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL antes da migração.')
const isDryRun = process.argv.includes('--dry-run')
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const MIGRATIONS = ['0001_schema.sql']
try {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Renomeia `backtests` antes de contar: a contagem lê a tabela em português pelo nome novo.
    await preparePortugueseDatabase(client)
    const portugueseCounts = await hasPortugueseDatabase(client) ? await countPortugueseRows(client) : null
    for (const file of MIGRATIONS) await client.query(await readFile(new URL(`../server/database/migrations/${file}`, import.meta.url), 'utf8'))
    const isConverted = await convertPortugueseDatabase(client)
    if (portugueseCounts) {
      const mismatches: string[] = []
      for (const [, english] of COPIED_TABLES) {
        const englishCount = Number((await client.query(`SELECT count(*) FROM ${english}`)).rows[0]?.count ?? 0)
        console.log(`${english.padEnd(18)} ${String(portugueseCounts[english]).padStart(7)} → ${englishCount}`)
        if (englishCount !== portugueseCounts[english]) mismatches.push(english)
      }
      if (mismatches.length) throw new Error(`Contagem diferente depois da cópia em: ${mismatches.join(', ')}. Nada foi gravado.`)
      await dropPortugueseTables(client)
    }
    const strategyCount = await client.query('SELECT count(*) FROM strategies')
    if (Number(strategyCount.rows[0]?.count) === 0) {
      for (const preset of ['rsi', 'ema', 'macd', 'bollinger'] as const) {
        const definition = createPresetStrategy(preset), id = randomUUID()
        await client.query('INSERT INTO strategies (id, name, description) VALUES ($1, $2, $3)', [id, definition.name, definition.description])
        await client.query('INSERT INTO strategy_versions (id, strategy_id, version, definition) VALUES ($1, $2, 1, $3)', [randomUUID(), id, JSON.stringify(definition)])
      }
    }
    if (isDryRun) {
      await client.query('ROLLBACK')
      console.log('Ensaio concluído: nada foi gravado.')
    } else {
      await client.query('COMMIT')
      console.log(isConverted ? 'Migração concluída: dados da estrutura em português copiados para as tabelas em inglês.' : 'Migração concluída: estrutura e quatro estratégias iniciais verificadas.')
    }
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
} finally { await pool.end() }
