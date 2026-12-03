import { runWorker } from '../server/services/worker'
const result = await runWorker()
console.log(result ?? { ok: true, message: 'Outro processamento já está ativo.' })
process.exit(0)
