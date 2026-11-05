import { readFile, appendFile, mkdir, writeFile } from 'node:fs/promises'
import { randomBytes, scryptSync } from 'node:crypto'
const file = new URL('../.env.local', import.meta.url)
let content = await readFile(file, 'utf8').catch(() => '')
const additions = []
const add = (key, value) => { if (!new RegExp(`^${key}=`, 'm').test(content)) { additions.push(`${key}=${value}`); content += `\n${key}=${value}` } }
add('NUXT_APP_SECRET', randomBytes(48).toString('base64url'))
add('CRON_SECRET', randomBytes(32).toString('base64url'))
add('ADMIN_LOGIN', 'matheus')
if (!/^ADMIN_PASSWORD_HASH=/m.test(content)) {
  const password = randomBytes(15).toString('base64url'), salt = randomBytes(16).toString('hex')
  add('ADMIN_PASSWORD_HASH', `scrypt1:${salt}:${scryptSync(password, salt, 64).toString('hex')}`)
  await mkdir(new URL('../.local/', import.meta.url), { recursive: true })
  await writeFile(new URL('../.local/acesso-admin.txt', import.meta.url), `Login: matheus\nSenha inicial: ${password}\n\nEste arquivo é privado e ignorado pelo Git.\n`, { mode: 0o600 })
}
add('ALLOW_DEMO_TRADING', 'false')
if (additions.length) await appendFile(file, `\n${additions.join('\n')}\n`, { mode: 0o600 })
console.log('Configuração local preparada. Credenciais iniciais em .local/acesso-admin.txt (ignorado pelo Git).')
