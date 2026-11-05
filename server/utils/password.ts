import { scrypt as rawScrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(rawScrypt)
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export async function verifyAdminPassword(password: string): Promise<boolean> {
  const [version, salt, stored] = (process.env.ADMIN_PASSWORD_HASH ?? '').split(':')
  if (version !== 'scrypt1' || !salt || !stored) return false
  const computed = await scrypt(password, salt, 64) as Buffer
  const expected = Buffer.from(stored, 'hex')
  return expected.length === computed.length && timingSafeEqual(expected, computed)
}
export function equalSecret(a: string, b: string): boolean {
  return !!a && !!b && timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}
