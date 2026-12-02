import { z } from 'zod'

// Todo o projeto importa o Zod por aqui, e não direto de 'zod', para que o idioma das
// mensagens padrão valha no cliente, no servidor, no trabalhador e nos testes.
// O locale `pt` do Zod é o de Portugal; ele só aparece como reserva, porque as regras
// do projeto levam mensagens próprias em português do Brasil.
z.config(z.locales.pt())

export { z, ZodError } from 'zod'

const formatoNumero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 })

/** Número inteiro entre `minimo` e `maximo`, com a mesma mensagem para tipo e limites. */
export function inteiroEntre(minimo: number, maximo: number, nome: string) {
  const mensagem = `${nome} deve ser um número inteiro entre ${formatoNumero.format(minimo)} e ${formatoNumero.format(maximo)}.`
  return z.number(mensagem).int(mensagem).min(minimo, mensagem).max(maximo, mensagem)
}

/** Número (com casas decimais) entre `minimo` e `maximo`. */
export function numeroEntre(minimo: number, maximo: number, nome: string, unidade = '') {
  const sufixo = unidade ? ` ${unidade}` : ''
  const mensagem = `${nome} deve ficar entre ${formatoNumero.format(minimo)}${sufixo} e ${formatoNumero.format(maximo)}${sufixo}.`
  return z.number(mensagem).min(minimo, mensagem).max(maximo, mensagem)
}

/** Texto aparado com até `maximo` caracteres e, se `minimo` > 0, pelo menos `minimo`. `nome` vem com artigo: "o nome da estratégia". */
export function textoEntre(minimo: number, maximo: number, nome: string) {
  const texto = z.string(`Informe ${nome}.`).trim().max(maximo, `${primeiraMaiuscula(nome)} pode ter até ${maximo} caracteres.`)
  if (minimo <= 0) return texto
  return texto.min(minimo, minimo === 1 ? `Informe ${nome}.` : `${primeiraMaiuscula(nome)} precisa ter ao menos ${minimo} caracteres.`)
}

function primeiraMaiuscula(texto: string) { return texto.charAt(0).toUpperCase() + texto.slice(1) }
