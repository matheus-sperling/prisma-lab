import assert from 'node:assert/strict'
const origem = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const cookie = process.env.TEST_ADMIN_COOKIE
if (!cookie) throw new Error('Informe TEST_ADMIN_COOKIE com o cookie da sessão local iniciada pelo Google.')
async function api(caminho, corpo) { const resposta = await fetch(origem + caminho, { headers: { cookie, origin: origem, ...(corpo ? { 'content-type': 'application/json' } : {}) }, ...(corpo ? { method: 'POST', body: JSON.stringify(corpo) } : {}) }); const resultado = await resposta.json(); if (!resposta.ok) throw new Error(JSON.stringify(resultado)); return resultado }
const estado = await api('/api/lab/estado')
const estrategia = estado.estrategias.find(linha => linha.definicao.nome.startsWith('RSI')) ?? estado.estrategias[0]
const teste = await api('/api/lab/backtests', { idVersaoEstrategia: estrategia.idVersao, opcoes: { inicio: Date.UTC(2026, 9, 3), fim: Date.UTC(2026, 9, 5) - 1, capitalInicial: 1000, taxa: .001, slippage: .0005 } })
console.log('Backtest real iniciado nas 40 moedas: ' + teste.id)
const inicio = Date.now()
let anterior = ''
while (Date.now() - inicio < 270000) {
  const detalhe = await api('/api/lab/backtests/' + teste.id)
  const progresso = `${detalhe.status}: ${detalhe.progresso}%`
  if (progresso !== anterior) { console.log(progresso); anterior = progresso }
  if (detalhe.status === 'falhou') throw new Error(detalhe.erro)
  if (detalhe.status === 'concluido') {
    assert.equal(detalhe.resultado.cobertura.length, 40)
    assert.match(detalhe.resultado.hashDados, /^[a-f0-9]{64}$/)
    assert.ok(Number.isFinite(detalhe.resultado.patrimonioFinal))
    const csv = await fetch(origem + `/api/lab/backtests/${teste.id}/exportar?formato=csv`, { headers: { cookie } })
    assert.equal(csv.status, 200)
    assert.ok((await csv.text()).includes('horario_utc,moeda,lado'))
    const dados = await api(`/api/lab/backtests/${teste.id}/dados`)
    assert.equal(dados.confereComOriginal, true)
    console.log(JSON.stringify({ sucesso: true, id: teste.id, moedas: detalhe.resultado.cobertura.length, negociacoes: detalhe.totalNegociacoes, patrimonioFinal: detalhe.resultado.patrimonioFinal, hashDeEntradaConferido: true, csvConferido: true }))
    process.exit(0)
  }
  await new Promise(resolver => setTimeout(resolver, 5000))
}
throw new Error('O backtest não terminou dentro da janela de verificação.')
