import assert from 'node:assert/strict'
const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const adminCookie = process.env.TEST_ADMIN_COOKIE
const advisorCookie = process.env.TEST_ADVISOR_COOKIE
const reviewerCookie = process.env.TEST_VIEWER_COOKIE
if (!adminCookie) throw new Error('Informe TEST_ADMIN_COOKIE com o cookie da sessão local iniciada pelo Google.')
const checks = []
async function request(path, { body, cookie, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const response = await fetch(origin + path, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
  const data = await response.json().catch(() => null)
  return { response, data }
}
const unauthorized = await request('/api/lab/state'); assert.equal(unauthorized.response.status, 401); checks.push('API privada exige autenticação')
const signIn = await request('/api/auth/google')
assert.equal(signIn.response.status, 302)
assert.equal(new URL(signIn.response.headers.get('location')).origin, 'https://accounts.google.com')
checks.push('Entrada redireciona para o Google')
const state = await request('/api/lab/state', { cookie: adminCookie }); assert.equal(state.response.status, 200); assert.equal(state.data.user.role, 'admin'); assert.equal(state.data.strategies.length >= 4, true); checks.push('Administrador consulta estratégias e estado no Neon')
const tickers = await request('/api/market/tickers', { cookie: adminCookie }); assert.equal(tickers.response.status, 200); assert.equal(tickers.data.tickers.length, 40); checks.push('40 cotações reais da Binance')
const candles = await request('/api/market/candles?symbol=BTCUSDT&interval=1h&limit=100', { cookie: adminCookie }); assert.equal(candles.response.status, 200); assert.equal(candles.data.candles.length, 100); checks.push('100 candles reais de BTC/USDT')
const invalidCoin = await request('/api/market/candles?symbol=NOTALLOWED&interval=1h&limit=100', { cookie: adminCookie }); assert.equal(invalidCoin.response.status, 400); checks.push('Moedas fora da carteira rejeitadas')
if (advisorCookie) {
  const advisorState = await request('/api/lab/state', { cookie: advisorCookie })
  assert.equal(advisorState.response.status, 200)
  assert.equal(advisorState.data.user.role, 'advisor')
  // Corpo vazio passa pela autorização e para na validação (400), sem alterar nada.
  for (const path of ['/api/lab/settings', '/api/lab/orders/manual']) {
    const allowed = await request(path, { cookie: advisorCookie, body: {} })
    assert.equal(allowed.response.status, 400)
  }
  const scheduler = await request('/api/lab/scheduler', { cookie: advisorCookie })
  assert.equal(scheduler.response.status, 200)
  checks.push('Orientador tem acesso completo')
}
if (reviewerCookie) {
  const reviewerState = await request('/api/lab/state', { cookie: reviewerCookie })
  assert.equal(reviewerState.response.status, 200)
  assert.equal(reviewerState.data.user.role, 'reviewer')
  for (const path of ['/api/lab/settings', '/api/lab/orders/manual', '/api/lab/connection']) {
    const denied = await request(path, { cookie: reviewerCookie, body: {} })
    assert.equal(denied.response.status, 403)
  }
  const secretDenied = await request('/api/lab/scheduler', { cookie: reviewerCookie })
  assert.equal(secretDenied.response.status, 403)
  checks.push('Avaliador tem acesso de leitura')
}
const cronDenied = await request('/api/cron', { body: {} }); assert.equal(cronDenied.response.status, 401); checks.push('Agendador exige segredo')
console.log(JSON.stringify({ origin, checks, success: true }, null, 2))
