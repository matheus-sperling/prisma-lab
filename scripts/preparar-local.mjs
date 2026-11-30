import { readFile, appendFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
const arquivo = new URL('../.env.local', import.meta.url)
let conteudo = await readFile(arquivo, 'utf8').catch(() => '')
const acrescimos = []
const acrescentar = (chave, valor) => { if (!new RegExp(`^${chave}=`, 'm').test(conteudo)) { acrescimos.push(`${chave}=${valor}`); conteudo += `\n${chave}=${valor}` } }
acrescentar('NUXT_APP_SECRET', randomBytes(48).toString('base64url'))
acrescentar('CRON_SECRET', randomBytes(32).toString('base64url'))
acrescentar('ADMIN_GOOGLE_EMAIL', '')
acrescentar('ALLOW_DEMO_TRADING', 'false')
if (acrescimos.length) await appendFile(arquivo, `\n${acrescimos.join('\n')}\n`, { mode: 0o600 })
console.log('Configuração local preparada em .env.local.')
