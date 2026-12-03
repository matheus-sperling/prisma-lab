// Traduz as recusas da Binance para mensagens em português. O `msg` original da Binance
// (em inglês) não é gravado nem mostrado; quem chama registra o texto só nos logs do servidor.
// Códigos: https://developers.binance.com/docs/binance-spot-api-docs/errors

const FILTER_MESSAGES: Record<string, string> = {
  LOT_SIZE: 'A quantidade está fora do lote mínimo, do lote máximo ou do passo de quantidade aceitos pelo par.',
  MARKET_LOT_SIZE: 'A quantidade está fora do lote mínimo, do lote máximo ou do passo de quantidade aceitos para ordens a mercado neste par.',
  MIN_NOTIONAL: 'O valor da ordem está abaixo do mínimo aceito pelo par.',
  NOTIONAL: 'O valor da ordem está fora do mínimo ou do máximo aceitos pelo par.',
  PRICE_FILTER: 'O preço está fora dos limites ou do passo de preço aceitos pelo par.',
  PERCENT_PRICE: 'O preço está longe demais do preço médio recente do par.',
  PERCENT_PRICE_BY_SIDE: 'O preço está longe demais do preço médio recente do par.',
  MAX_NUM_ORDERS: 'A conta atingiu o número máximo de ordens abertas neste par.',
  MAX_POSITION: 'A ordem ultrapassaria a posição máxima permitida neste par.',
}

const MESSAGES_BY_CODE: Record<number, string> = {
  [-1000]: 'A Binance teve um erro desconhecido ao processar a requisição.',
  [-1001]: 'A Binance perdeu a conexão interna ao processar a requisição. Tente de novo em instantes.',
  [-1003]: 'Limite de requisições da Binance atingido. Aguarde um minuto antes de tentar de novo.',
  [-1006]: 'A Binance não confirmou o resultado a tempo. O estado da ordem precisa ser consultado.',
  [-1007]: 'A Binance não respondeu a tempo. O estado da ordem precisa ser consultado.',
  [-1008]: 'A Binance está sobrecarregada no momento. Tente de novo em instantes.',
  [-1013]: 'Quantidade ou valor inválido para este par.',
  [-1015]: 'Limite de novas ordens da Binance atingido. Aguarde antes de enviar outra.',
  [-1021]: 'O horário da requisição ficou fora da janela aceita pela Binance. O relógio será sincronizado de novo; tente outra vez.',
  [-1022]: 'Assinatura da requisição inválida. Confira a chave secreta da Binance Demo.',
  [-1100]: 'A Binance recusou um parâmetro da requisição.',
  [-1101]: 'A Binance recusou os parâmetros da requisição.',
  [-1102]: 'Faltou um parâmetro obrigatório na requisição à Binance.',
  [-1104]: 'A Binance recusou parâmetros que não esperava na requisição.',
  [-1106]: 'A Binance recusou um parâmetro que não se aplica a esta ordem.',
  [-1111]: 'A quantidade ou o valor tem mais casas decimais do que o par aceita.',
  [-1121]: 'Par de negociação inválido na Binance.',
  [-2010]: 'A Binance recusou a nova ordem.',
  [-2013]: 'A ordem não existe na Binance.',
  [-2014]: 'Formato da chave de API da Binance Demo inválido.',
  [-2015]: 'Chave de API da Binance Demo inválida ou sem permissão para esta ação ou para este IP.',
  [-2018]: 'Saldo insuficiente na conta demo para esta ordem.',
  [-2019]: 'Margem insuficiente na conta demo para esta ordem.',
}

/** `codigo` é o `code` da Binance (ou o status HTTP, quando a resposta não trouxe código); `mensagemOriginal` é o `msg`. */
export function translateBinanceError(code: number, originalMessage: string | undefined, status: number): string {
  const original = originalMessage ?? ''
  if (/insufficient balance/i.test(original)) return MESSAGES_BY_CODE[-2018]!
  const filter = /Filter failure:\s*([A-Z_]+)/i.exec(original)?.[1]?.toUpperCase()
  if (filter) return FILTER_MESSAGES[filter] ?? `A ordem foi recusada pelo filtro ${filter} da Binance.`
  if (/market is closed/i.test(original)) return 'O mercado deste par está fechado na Binance.'
  if (MESSAGES_BY_CODE[code]) return MESSAGES_BY_CODE[code]
  if (status === 429) return MESSAGES_BY_CODE[-1003]!
  if (status === 418) return 'A Binance bloqueou temporariamente este IP por excesso de requisições. Aguarde antes de tentar de novo.'
  if (status === 401 || status === 403) return 'A Binance recusou o acesso. Confira as chaves da Binance Demo e as permissões da conta.'
  if (status >= 500) return `A Binance está com instabilidade (HTTP ${status}). Tente de novo em instantes.`
  return `A Binance recusou a requisição (código ${code}).`
}
