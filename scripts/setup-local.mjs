import { readFile, appendFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
const file = new URL('../.env.local', import.meta.url)
let content = await readFile(file, 'utf8').catch(() => '')
const additions = []
const add = (key, value) => { if (!new RegExp(`^${key}=`, 'm').test(content)) { additions.push(`${key}=${value}`); content += `\n${key}=${value}` } }
add('NUXT_APP_SECRET', randomBytes(48).toString('base64url'))
add('CRON_SECRET', randomBytes(32).toString('base64url'))
add('ADMIN_GOOGLE_EMAIL', '')
add('ALLOW_DEMO_TRADING', 'false')
if (additions.length) await appendFile(file, `\n${additions.join('\n')}\n`, { mode: 0o600 })
console.log('Configuração local preparada em .env.local.')
