import { readFile, appendFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
const file = new URL('../.env.local', import.meta.url)
let content = await readFile(file, 'utf8').catch(() => '')
const appended = []
const appendVariable = (key, value) => { if (!new RegExp(`^${key}=`, 'm').test(content)) { appended.push(`${key}=${value}`); content += `\n${key}=${value}` } }
appendVariable('NUXT_APP_SECRET', randomBytes(48).toString('base64url'))
appendVariable('CRON_SECRET', randomBytes(32).toString('base64url'))
appendVariable('ADMIN_GOOGLE_EMAIL', '')
appendVariable('ALLOW_DEMO_TRADING', 'false')
if (appended.length) await appendFile(file, `\n${appended.join('\n')}\n`, { mode: 0o600 })
console.log('Configuração local preparada em .env.local.')
