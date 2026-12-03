import assert from 'node:assert/strict'
const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const cookie = process.env.TEST_ADMIN_COOKIE
if (!cookie) throw new Error('Informe TEST_ADMIN_COOKIE com o cookie da sessão local iniciada pelo Google.')
async function api(path, body) { const response = await fetch(origin + path, { headers: { cookie, origin, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }); const result = await response.json(); if (!response.ok) throw new Error(JSON.stringify(result)); return result }
const state = await api('/api/lab/state')
const strategy = state.strategies.find(row => row.definition.name.startsWith('RSI')) ?? state.strategies[0]
const backtest = await api('/api/lab/backtests', { strategyVersionId: strategy.versionId, options: { startTime: Date.UTC(2026, 9, 3), endTime: Date.UTC(2026, 9, 5) - 1, initialCapital: 1000, feeRate: .001, slippageRate: .0005 } })
console.log('Backtest real iniciado nas 40 moedas: ' + backtest.id)
const start = Date.now()
let previous = ''
while (Date.now() - start < 270000) {
  const detail = await api('/api/lab/backtests/' + backtest.id)
  const progress = `${detail.status}: ${detail.progress}%`
  if (progress !== previous) { console.log(progress); previous = progress }
  if (detail.status === 'failed') throw new Error(detail.error)
  if (detail.status === 'completed') {
    assert.equal(detail.result.coverage.length, 40)
    assert.match(detail.result.dataHash, /^[a-f0-9]{64}$/)
    assert.ok(Number.isFinite(detail.result.finalEquity))
    const csv = await fetch(origin + `/api/lab/backtests/${backtest.id}/export?format=csv`, { headers: { cookie } })
    assert.equal(csv.status, 200)
    assert.ok((await csv.text()).includes('horario_utc,moeda,lado'))
    const data = await api(`/api/lab/backtests/${backtest.id}/data`)
    assert.equal(data.matchesOriginal, true)
    console.log(JSON.stringify({ success: true, id: backtest.id, coins: detail.result.coverage.length, trades: detail.totalTradeCount, finalEquity: detail.result.finalEquity, isInputHashVerified: true, isCsvVerified: true }))
    process.exit(0)
  }
  await new Promise(resolve => setTimeout(resolve, 5000))
}
throw new Error('O backtest não terminou dentro da janela de verificação.')
