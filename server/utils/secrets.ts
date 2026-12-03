import { timingSafeEqual, createHash } from 'node:crypto'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Compara segredos em tempo constante, para não vazar informação pelo tempo de resposta. */
export function areSecretsEqual(a: string, b: string): boolean {
  return !!a && !!b && timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}
