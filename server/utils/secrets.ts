import { timingSafeEqual, createHash } from 'node:crypto'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function equalSecret(a: string, b: string): boolean {
  return !!a && !!b && timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}
