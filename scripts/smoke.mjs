import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const origin = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const access = await readFile(new URL('../.local/acesso-admin.txt', import.meta.url), 'utf8')
const password = access.match(/^Senha inicial: (.+)$/m)?.[1]
if (!password) throw new Error('Acesso local não encontrado.')
const checks = []
async function request(path, { body, cookie, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const response = await fetch(origin + path, { method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
  const data = await response.json().catch(() => null)
  return { response, data, cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') }
}
const unauthorized = await request('/api/lab/state'); assert.equal(unauthorized.response.status, 401); checks.push('API privada exige autenticação')
const login = await request('/api/auth/login', { body: { login: 'matheus', password } }); assert.equal(login.response.status, 200, JSON.stringify(login.data)); assert.ok(login.cookie)
const owner = login.cookie; checks.push('Login real de administrador')
const state = await request('/api/lab/state', { cookie: owner }); assert.equal(state.response.status, 200, JSON.stringify(state.data)); assert.equal(state.data.strategies.length >= 4, true); checks.push('Leitura de estratégias e estado no Neon')
const quotes = await request('/api/market/tickers', { cookie: owner }); assert.equal(quotes.response.status, 200); assert.equal(quotes.data.tickers.length, 40); checks.push('40 cotações reais da Binance')
const candles = await request('/api/market/candles?symbol=BTCUSDT&interval=1h&limit=100', { cookie: owner }); assert.equal(candles.response.status, 200); assert.equal(candles.data.candles.length, 100); checks.push('100 candles reais de BTC/USDT')
const invalidCoin = await request('/api/market/candles?symbol=NOTALLOWED&interval=1h&limit=100', { cookie: owner }); assert.equal(invalidCoin.response.status, 400); checks.push('Moedas fora da carteira rejeitadas')
const viewerInvite = await request('/api/lab/invites', { cookie: owner, body: { name: 'Verificação técnica de acesso', days: 1 } }); assert.equal(viewerInvite.response.status, 200)
const token = new URL(viewerInvite.data.path, origin).searchParams.get('token')
const redeemed = await request('/api/auth/invite', { body: { token } }); assert.equal(redeemed.response.status, 200); const viewer = redeemed.cookie
const viewerState = await request('/api/lab/state', { cookie: viewer }); assert.equal(viewerState.response.status, 200); assert.equal(viewerState.data.user.role, 'viewer')
for (const path of ['/api/lab/settings', '/api/lab/orders/manual', '/api/lab/connection']) { const denied = await request(path, { cookie: viewer, body: { tradingEnabled: true } }); assert.equal(denied.response.status, 403) }
const deniedSecret = await request('/api/lab/scheduler', { cookie: viewer }); assert.equal(deniedSecret.response.status, 403); checks.push('Avaliador consulta e não opera nem acessa o segredo do agendador')
const replay = await request('/api/auth/invite', { body: { token } }); assert.equal(replay.response.status, 401); checks.push('Convite de uso único')
await request(`/api/lab/invites/${viewerInvite.data.id}/revoke`, { cookie: owner, body: {} }); const revoked = await request('/api/lab/state', { cookie: viewer }); assert.equal(revoked.response.status, 401); checks.push('Revogação bloqueia sessões existentes')
const deniedCron = await request('/api/cron', { body: {} }); assert.equal(deniedCron.response.status, 401); checks.push('Agendador exige segredo')
console.log(JSON.stringify({ origin, checks, success: true }, null, 2))
