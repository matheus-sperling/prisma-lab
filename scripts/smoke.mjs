import assert from 'node:assert/strict'
const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const owner = process.env.TEST_ADMIN_COOKIE
const advisor = process.env.TEST_ADVISOR_COOKIE
if (!owner) throw new Error('Informe TEST_ADMIN_COOKIE com o cookie da sessão local iniciada pelo Google.')
const checks = []
async function request(path, { body, cookie, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const response = await fetch(origin + path, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
  const data = await response.json().catch(() => null)
  return { response, data }
}
const unauthorized = await request('/api/lab/state'); assert.equal(unauthorized.response.status, 401); checks.push('API privada exige autenticação')
const login = await request('/api/auth/google')
assert.equal(login.response.status, 302)
assert.equal(new URL(login.response.headers.get('location')).origin, 'https://accounts.google.com')
checks.push('Entrada redireciona para o Google')
const state = await request('/api/lab/state', { cookie: owner }); assert.equal(state.response.status, 200); assert.equal(state.data.user.role, 'admin'); assert.equal(state.data.strategies.length >= 4, true); checks.push('Administrador consulta estratégias e estado no Neon')
const quotes = await request('/api/market/tickers', { cookie: owner }); assert.equal(quotes.response.status, 200); assert.equal(quotes.data.tickers.length, 40); checks.push('40 cotações reais da Binance')
const candles = await request('/api/market/candles?symbol=BTCUSDT&interval=1h&limit=100', { cookie: owner }); assert.equal(candles.response.status, 200); assert.equal(candles.data.candles.length, 100); checks.push('100 candles reais de BTC/USDT')
const invalidCoin = await request('/api/market/candles?symbol=NOTALLOWED&interval=1h&limit=100', { cookie: owner }); assert.equal(invalidCoin.response.status, 400); checks.push('Moedas fora da carteira rejeitadas')
if (advisor) {
  const advisorState = await request('/api/lab/state', { cookie: advisor })
  assert.equal(advisorState.response.status, 200)
  assert.equal(advisorState.data.user.role, 'advisor')
  for (const path of ['/api/lab/settings', '/api/lab/orders/manual', '/api/lab/connection']) {
    const denied = await request(path, { cookie: advisor, body: {} })
    assert.equal(denied.response.status, 403)
  }
  const deniedSecret = await request('/api/lab/scheduler', { cookie: advisor })
  assert.equal(deniedSecret.response.status, 403)
  checks.push('Orientador tem acesso de leitura')
}
const deniedCron = await request('/api/cron', { body: {} }); assert.equal(deniedCron.response.status, 401); checks.push('Agendador exige segredo')
console.log(JSON.stringify({ origin, checks, success: true }, null, 2))
