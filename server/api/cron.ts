import { waitUntil } from '@vercel/functions'
import { createError, defineEventHandler, getHeader, setResponseStatus } from 'h3'
import { areSecretsEqual } from '../utils/secrets'
import { runWorker } from '../services/worker'
export default defineEventHandler(event => {
  if (!areSecretsEqual(getHeader(event, 'authorization') ?? '', `Bearer ${process.env.CRON_SECRET ?? ''}`) || !process.env.CRON_SECRET) throw createError({ statusCode: 401, statusMessage: 'Agendador não autorizado.' })
  waitUntil(runWorker().catch(error => console.error('worker:', error instanceof Error ? error.message : 'error')))
  setResponseStatus(event, 202)
  return { isAccepted: true }
})
