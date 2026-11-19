import { config } from 'dotenv'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, delimiter, resolve } from 'node:path'
config({ path: '.env.local', quiet: true })
const packagePath = (process.env.PATH ?? '').split(delimiter).map(path => resolve(path, '../vercel/package.json')).find(existsSync)
if (!packagePath) throw new Error('Execute com: npm exec --yes --package=vercel -- node scripts/sync-vercel-env.mjs')
const packageInfo = JSON.parse(readFileSync(packagePath, 'utf8'))
const cli = resolve(dirname(packagePath), typeof packageInfo.bin === 'string' ? packageInfo.bin : packageInfo.bin.vercel)
const keys = ['NUXT_APP_SECRET', 'CRON_SECRET', 'ALLOW_DEMO_TRADING']
if (process.env.ADMIN_GOOGLE_EMAIL) keys.push('ADMIN_GOOGLE_EMAIL')
for (const key of keys) {
  if (!process.env[key]) throw new Error(`${key} não configurada.`)
  await new Promise((resolve, reject) => {
    // Values travel through stdin only, never command arguments or logs.
    const child = spawn(process.execPath, [cli, 'env', 'add', key, '--environment', 'production,preview', '--type', key === 'ALLOW_DEMO_TRADING' ? 'config' : 'secret', '--force', '--yes', '--scope', 'matheus-sperlings-projects'], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
    let stderr = ''
    child.stderr.on('data', chunk => { stderr += String(chunk) })
    child.on('error', reject)
    child.on('close', code => { if (code === 0) { console.log(`${key}: sincronizada com a Vercel.`); resolve() } else reject(new Error(`Não foi possível sincronizar ${key}: ${stderr.replaceAll(process.env[key], '[redacted]')}`)) })
    child.stdin.end(process.env[key])
  })
}
