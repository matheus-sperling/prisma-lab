import { z } from 'zod'

// Todo o projeto importa o Zod por aqui, e não direto de 'zod', para que o idioma das
// mensagens padrão valha no cliente, no servidor, no trabalhador e nos testes.
// O locale `pt` do Zod é o de Portugal; ele só aparece como reserva, porque as regras
// do projeto levam mensagens próprias em português do Brasil.
z.config(z.locales.pt())

export { z, ZodError } from 'zod'

const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 })

/** Número inteiro entre `minimo` e `maximo`, com a mesma mensagem para tipo e limites. */
export function integerBetween(minimum: number, maximum: number, name: string) {
  const message = `${name} deve ser um número inteiro entre ${numberFormat.format(minimum)} e ${numberFormat.format(maximum)}.`
  return z.number(message).int(message).min(minimum, message).max(maximum, message)
}

/** Número (com casas decimais) entre `minimo` e `maximo`. */
export function numberBetween(minimum: number, maximum: number, name: string, unit = '') {
  const suffix = unit ? ` ${unit}` : ''
  const message = `${name} deve ficar entre ${numberFormat.format(minimum)}${suffix} e ${numberFormat.format(maximum)}${suffix}.`
  return z.number(message).min(minimum, message).max(maximum, message)
}

/** Texto aparado com até `maximo` caracteres e, se `minimo` > 0, pelo menos `minimo`. `nome` vem com artigo: "o nome da estratégia". */
export function textBetween(minimum: number, maximum: number, name: string) {
  const text = z.string(`Informe ${name}.`).trim().max(maximum, `${capitalize(name)} pode ter até ${maximum} caracteres.`)
  if (minimum <= 0) return text
  return text.min(minimum, minimum === 1 ? `Informe ${name}.` : `${capitalize(name)} precisa ter ao menos ${minimum} caracteres.`)
}

function capitalize(text: string) { return text.charAt(0).toUpperCase() + text.slice(1) }
