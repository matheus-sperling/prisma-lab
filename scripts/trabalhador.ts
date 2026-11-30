import { executarTrabalhador } from '../server/servicos/trabalhador'
const resultado = await executarTrabalhador()
console.log(resultado ?? { ok: true, mensagem: 'Outro processamento já está ativo.' })
process.exit(0)
