import { waitUntil } from '@vercel/functions'
import { createError, defineEventHandler, getHeader, setResponseStatus } from 'h3'
import { segredosIguais } from '../utils/segredos'
import { executarTrabalhador } from '../servicos/trabalhador'
export default defineEventHandler(event => {
  if (!segredosIguais(getHeader(event, 'authorization') ?? '', `Bearer ${process.env.CRON_SECRET ?? ''}`) || !process.env.CRON_SECRET) throw createError({ statusCode: 401, statusMessage: 'Agendador não autorizado.' })
  waitUntil(executarTrabalhador().catch(erro => console.error('trabalhador:', erro instanceof Error ? erro.message : 'erro')))
  setResponseStatus(event, 202)
  return { aceito: true }
})
