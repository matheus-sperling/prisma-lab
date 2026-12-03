import { createError, defineEventHandler, getHeader, getMethod, getRequestURL } from 'h3'
export default defineEventHandler(event => {
  const method = getMethod(event)
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return
  if (getRequestURL(event).pathname === '/api/cron') return
  const origin = getHeader(event, 'origin')
  if (origin) {
    const ownHost = getHeader(event, 'host')
    let originHost = ''
    try { originHost = new URL(origin).host } catch { /* Origem malformada: recusada logo abaixo. */ }
    if (originHost !== ownHost) throw createError({ statusCode: 403, statusMessage: 'Origem inválida.' })
  }
  const contentType = getHeader(event, 'content-type')
  if (contentType && !contentType.startsWith('application/json')) throw createError({ statusCode: 415, statusMessage: 'Envie dados JSON.' })
})
