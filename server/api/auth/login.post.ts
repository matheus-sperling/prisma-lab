import { createError, defineEventHandler, getRequestIP, readBody } from 'h3'
import { z } from 'zod'
import { sql, eq } from 'drizzle-orm'
import { getDb } from '../../db'
import { loginAttempts } from '../../db/schema'
import { hashToken, verifyAdminPassword } from '../../utils/password'
import { withSavedProfile } from '../../utils/profile'
export default defineEventHandler(async event => {
  const body = z.object({ login: z.string().max(100), password: z.string().min(1).max(200) }).parse(await readBody(event))
  const key = hashToken(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')
  const result = await getDb().execute(sql`INSERT INTO login_attempts (key,attempts,reset_at) VALUES (${key},1,now()+interval '15 minutes') ON CONFLICT (key) DO UPDATE SET attempts=CASE WHEN login_attempts.reset_at < now() THEN 1 ELSE login_attempts.attempts+1 END,reset_at=CASE WHEN login_attempts.reset_at < now() THEN now()+interval '15 minutes' ELSE login_attempts.reset_at END RETURNING attempts`)
  if (Number(result.rows[0]?.attempts) > 10) throw createError({ statusCode: 429, statusMessage: 'Muitas tentativas. Tente novamente em 15 minutos.' })
  if (body.login !== process.env.ADMIN_LOGIN || !await verifyAdminPassword(body.password)) throw createError({ statusCode: 401, statusMessage: 'Login ou senha inválidos.' })
  await getDb().delete(loginAttempts).where(eq(loginAttempts.key, key))
  const user = await withSavedProfile({ id: `admin:${hashToken(process.env.ADMIN_PASSWORD_HASH!).slice(0, 16)}`, name: body.login, role: 'admin' })
  await replaceUserSession(event, { user, loggedInAt: new Date().toISOString() }, { maxAge: 86400 })
  return { ok: true }
})
