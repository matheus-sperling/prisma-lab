import { config } from 'dotenv'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, delimiter, resolve } from 'node:path'
config({ path: '.env.local', quiet: true })
const caminhoPacote = (process.env.PATH ?? '').split(delimiter).map(caminho => resolve(caminho, '../vercel/package.json')).find(existsSync)
if (!caminhoPacote) throw new Error('Execute com: npm exec --yes --package=vercel -- node scripts/sincronizar-env-vercel.mjs')
const infoPacote = JSON.parse(readFileSync(caminhoPacote, 'utf8'))
const cli = resolve(dirname(caminhoPacote), typeof infoPacote.bin === 'string' ? infoPacote.bin : infoPacote.bin.vercel)
const chaves = ['NUXT_APP_SECRET', 'CRON_SECRET', 'ALLOW_DEMO_TRADING']
if (process.env.ADMIN_GOOGLE_EMAIL) chaves.push('ADMIN_GOOGLE_EMAIL')
for (const chave of chaves) {
  if (!process.env[chave]) throw new Error(`${chave} não configurada.`)
  await new Promise((resolver, rejeitar) => {
    // Os valores passam só pela entrada padrão, nunca por argumentos de comando ou logs.
    const filho = spawn(process.execPath, [cli, 'env', 'add', chave, '--environment', 'production,preview', '--type', chave === 'ALLOW_DEMO_TRADING' ? 'config' : 'secret', '--force', '--yes', '--scope', 'matheus-sperlings-projects'], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
    let saidaErro = ''
    filho.stderr.on('data', pedaco => { saidaErro += String(pedaco) })
    filho.on('error', rejeitar)
    filho.on('close', codigo => { if (codigo === 0) { console.log(`${chave}: sincronizada com a Vercel.`); resolver() } else rejeitar(new Error(`Não foi possível sincronizar ${chave}: ${saidaErro.replaceAll(process.env[chave], '[oculto]')}`)) })
    filho.stdin.end(process.env[chave])
  })
}
