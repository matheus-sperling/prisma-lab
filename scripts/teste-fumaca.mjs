import assert from 'node:assert/strict'
const origem = process.env.TEST_ORIGIN ?? 'http://127.0.0.1:3000'
const administrador = process.env.TEST_ADMIN_COOKIE
const orientador = process.env.TEST_ADVISOR_COOKIE
const avaliador = process.env.TEST_VIEWER_COOKIE
if (!administrador) throw new Error('Informe TEST_ADMIN_COOKIE com o cookie da sessão local iniciada pelo Google.')
const verificacoes = []
async function requisitar(caminho, { corpo, cookie, metodo = corpo === undefined ? 'GET' : 'POST' } = {}) {
  const resposta = await fetch(origem + caminho, { method: metodo, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}), origin: origem }, ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}) })
  const dados = await resposta.json().catch(() => null)
  return { resposta, dados }
}
const semAutorizacao = await requisitar('/api/lab/estado'); assert.equal(semAutorizacao.resposta.status, 401); verificacoes.push('API privada exige autenticação')
const entrada = await requisitar('/api/auth/google')
assert.equal(entrada.resposta.status, 302)
assert.equal(new URL(entrada.resposta.headers.get('location')).origin, 'https://accounts.google.com')
verificacoes.push('Entrada redireciona para o Google')
const estado = await requisitar('/api/lab/estado', { cookie: administrador }); assert.equal(estado.resposta.status, 200); assert.equal(estado.dados.usuario.papel, 'administrador'); assert.equal(estado.dados.estrategias.length >= 4, true); verificacoes.push('Administrador consulta estratégias e estado no Neon')
const cotacoes = await requisitar('/api/mercado/cotacoes', { cookie: administrador }); assert.equal(cotacoes.resposta.status, 200); assert.equal(cotacoes.dados.cotacoes.length, 40); verificacoes.push('40 cotações reais da Binance')
const candles = await requisitar('/api/mercado/candles?simbolo=BTCUSDT&intervalo=1h&limite=100', { cookie: administrador }); assert.equal(candles.resposta.status, 200); assert.equal(candles.dados.candles.length, 100); verificacoes.push('100 candles reais de BTC/USDT')
const moedaInvalida = await requisitar('/api/mercado/candles?simbolo=NOTALLOWED&intervalo=1h&limite=100', { cookie: administrador }); assert.equal(moedaInvalida.resposta.status, 400); verificacoes.push('Moedas fora da carteira rejeitadas')
if (orientador) {
  const estadoOrientador = await requisitar('/api/lab/estado', { cookie: orientador })
  assert.equal(estadoOrientador.resposta.status, 200)
  assert.equal(estadoOrientador.dados.usuario.papel, 'orientador')
  // Corpo vazio passa pela autorização e para na validação (400), sem alterar nada.
  for (const caminho of ['/api/lab/configuracoes', '/api/lab/ordens/manual']) {
    const permitido = await requisitar(caminho, { cookie: orientador, corpo: {} })
    assert.equal(permitido.resposta.status, 400)
  }
  const agendador = await requisitar('/api/lab/agendador', { cookie: orientador })
  assert.equal(agendador.resposta.status, 200)
  verificacoes.push('Orientador tem acesso completo')
}
if (avaliador) {
  const estadoAvaliador = await requisitar('/api/lab/estado', { cookie: avaliador })
  assert.equal(estadoAvaliador.resposta.status, 200)
  assert.equal(estadoAvaliador.dados.usuario.papel, 'avaliador')
  for (const caminho of ['/api/lab/configuracoes', '/api/lab/ordens/manual', '/api/lab/conexao']) {
    const negado = await requisitar(caminho, { cookie: avaliador, corpo: {} })
    assert.equal(negado.resposta.status, 403)
  }
  const segredoNegado = await requisitar('/api/lab/agendador', { cookie: avaliador })
  assert.equal(segredoNegado.resposta.status, 403)
  verificacoes.push('Avaliador tem acesso de leitura')
}
const cronNegado = await requisitar('/api/cron', { corpo: {} }); assert.equal(cronNegado.resposta.status, 401); verificacoes.push('Agendador exige segredo')
console.log(JSON.stringify({ origem, verificacoes, sucesso: true }, null, 2))
