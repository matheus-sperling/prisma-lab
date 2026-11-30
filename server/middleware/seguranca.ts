import { createError, defineEventHandler, getHeader, getMethod, getRequestURL } from 'h3'
export default defineEventHandler(event => {
  const metodo = getMethod(event)
  if (['GET', 'HEAD', 'OPTIONS'].includes(metodo)) return
  if (getRequestURL(event).pathname === '/api/cron') return
  const origem = getHeader(event, 'origin')
  if (origem) {
    const hostProprio = getHeader(event, 'host')
    let hostOrigem = ''
    try { hostOrigem = new URL(origem).host } catch { /* Origem malformada: recusada logo abaixo. */ }
    if (hostOrigem !== hostProprio) throw createError({ statusCode: 403, statusMessage: 'Origem inválida.' })
  }
  const tipo = getHeader(event, 'content-type')
  if (tipo && !tipo.startsWith('application/json')) throw createError({ statusCode: 415, statusMessage: 'Envie dados JSON.' })
})
