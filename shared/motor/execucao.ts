import Decimal from 'decimal.js'

export interface SaldoExperimento { caixa: string; quantidade: string; custoBase: string; resultadoRealizado: string }
export interface ExecucaoRealizada { lado: 'BUY' | 'SELL'; preco: string; quantidade: string; comissao: string; ativoComissao: string; ativoBase: string }
export function contabilizarExecucao(saldo: SaldoExperimento, execucao: ExecucaoRealizada): SaldoExperimento {
  let caixa = new Decimal(saldo.caixa), quantidade = new Decimal(saldo.quantidade), custo = new Decimal(saldo.custoBase), realizado = new Decimal(saldo.resultadoRealizado)
  const qtd = new Decimal(execucao.quantidade), valor = qtd.mul(execucao.preco), taxa = new Decimal(execucao.comissao)
  if (execucao.lado === 'BUY') {
    const taxaCotacao = execucao.ativoComissao === 'USDT' ? taxa : new Decimal(0)
    caixa = caixa.minus(valor).minus(taxaCotacao)
    quantidade = quantidade.plus(qtd).minus(execucao.ativoComissao === execucao.ativoBase ? taxa : 0)
    custo = custo.plus(valor).plus(taxaCotacao)
  } else {
    const taxaBase = execucao.ativoComissao === execucao.ativoBase ? taxa : new Decimal(0), removida = qtd.plus(taxaBase)
    if (removida.gt(quantidade.plus('0.000000000000000001'))) throw new Error('A venda excede a posição deste experimento.')
    const custoLiberado = quantidade.gt(0) ? custo.mul(removida).div(quantidade) : new Decimal(0)
    const receita = valor.minus(execucao.ativoComissao === 'USDT' ? taxa : 0)
    caixa = caixa.plus(receita); quantidade = Decimal.max(0, quantidade.minus(removida)); custo = Decimal.max(0, custo.minus(custoLiberado)); realizado = realizado.plus(receita).minus(custoLiberado)
  }
  if (caixa.lt('-0.000001')) throw new Error('A execução excede o caixa reservado para este experimento.')
  return { caixa: Decimal.max(0, caixa).toFixed(18), quantidade: quantidade.toFixed(18), custoBase: custo.toFixed(18), resultadoRealizado: realizado.toFixed(18) }
}
export function arredondarPasso(quantidade: Decimal.Value, passo: Decimal.Value): string {
  const valor = new Decimal(quantidade), tamanho = new Decimal(passo)
  return tamanho.gt(0) ? valor.div(tamanho).floor().mul(tamanho).toFixed() : valor.toFixed()
}
export function gerarIdOrdemCliente(idExperimento: string, idIntencao: string): string { return `lab_${idExperimento.replaceAll('-', '').slice(0, 8)}_${idIntencao.replaceAll('-', '').slice(0, 20)}` }
