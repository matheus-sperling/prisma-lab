import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { Pool, neonConfig } from '@neondatabase/serverless'
import ws from 'ws'
import { modeloPredefinido } from '../shared/utils/estrategia'
import { migrarBancoLegado, prepararBancoLegado } from '../server/banco/legado'

neonConfig.webSocketConstructor = ws
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL antes da migração.')
const conjunto = new Pool({ connectionString: process.env.DATABASE_URL })
const MIGRACOES = ['0001_estrutura.sql']
try {
  const cliente = await conjunto.connect()
  try {
    await cliente.query('BEGIN')
    await prepararBancoLegado(cliente)
    for (const arquivo of MIGRACOES) await cliente.query(await readFile(new URL(`../server/banco/migracoes/${arquivo}`, import.meta.url), 'utf8'))
    const convertido = await migrarBancoLegado(cliente)
    const contagem = await cliente.query('SELECT count(*) FROM estrategias')
    if (Number(contagem.rows[0].count) === 0) {
      for (const tipo of ['rsi', 'ema', 'macd', 'bollinger'] as const) {
        const definicao = modeloPredefinido(tipo), id = randomUUID()
        await cliente.query('INSERT INTO estrategias (id, nome, descricao) VALUES ($1, $2, $3)', [id, definicao.nome, definicao.descricao])
        await cliente.query('INSERT INTO versoes_estrategia (id, id_estrategia, versao, definicao) VALUES ($1, $2, 1, $3)', [randomUUID(), id, JSON.stringify(definicao)])
      }
    }
    await cliente.query('COMMIT')
    console.log(convertido ? 'Migração concluída: dados da estrutura anterior copiados para as tabelas novas.' : 'Migração concluída: estrutura e quatro estratégias iniciais verificadas.')
  } catch (erro) { await cliente.query('ROLLBACK'); throw erro } finally { cliente.release() }
} finally { await conjunto.end() }
