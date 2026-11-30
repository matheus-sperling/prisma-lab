// Shaders do fundo: o tecido do slides-prova em preto fosco (dobras, trama de sarja, grão de filme,
// reflexo estreito, mira de gráfico no mouse), com gráficos de candles impressos no lugar do halftone, das
// listras e dos rebites. Cada faixa é um gráfico inclinado em "\" que rola o tempo todo.

// Cores de filme fino vistas no tecido, em ordem ao longo do ciclo (de holo-spectrum.js).
const GLSL_ESPECTRO = /* glsl */ `
vec3 espectro(float k) {
  float x = fract(k) * 7.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  vec3 c0 = vec3(.62, .95, .24), c1 = vec3(.16, .86, .55), c2 = vec3(.15, .80, .95);
  vec3 c3 = vec3(.20, .38, 1.0), c4 = vec3(.58, .32, 1.0), c5 = vec3(1.0, .16, .30), c6 = vec3(1.0, .74, .22);
  vec3 a = x < 1.0 ? c0 : x < 2.0 ? c1 : x < 3.0 ? c2 : x < 4.0 ? c3 : x < 5.0 ? c4 : x < 6.0 ? c5 : c6;
  vec3 b = x < 1.0 ? c1 : x < 2.0 ? c2 : x < 3.0 ? c3 : x < 4.0 ? c4 : x < 5.0 ? c5 : x < 6.0 ? c6 : c0;
  return mix(a, b, f);
}`

// Ruído e a deformação lenta do tecido.
const GLSL_TECIDO = /* glsl */ `
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
// Ruído suave de uma dimensão, com uma semente por gráfico.
float ruido1(float x, float s) {
  float i = floor(x), f = fract(x);
  return mix(hash(vec2(i, s)), hash(vec2(i + 1., s)), f * f * (3. - 2. * f));
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { v += a * ruido(p); p = m * p; a *= .5; }
  return v;
}
const float ROT_C = .82, ROT_S = .57;
vec2 deformar(vec2 p, float t) {
  return vec2(fbm(p * 1.15 + vec2(0., t * .035)), fbm(p * 1.15 + vec2(5.2, 1.3) - vec2(t * .028, 0.))) - .5;
}`

export const VERTICE = /* glsl */ `#version 300 es
in vec2 aPosicao;
void main() { gl_Position = vec4(aPosicao, 0., 1.); }`

export const FRAGMENTO = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolucao;
uniform float uAlturaCss;
uniform float uTempo;
uniform vec2 uLuz;
uniform float uIntensidade;
uniform float uHolofote;          // 1: luz concentrada perto de uLuz; 0: luz difusa e uniforme
uniform vec3 uCursor;         // cursor.xy, presença da mira (0..1)
uniform vec4 uCartao;           // cartão sobre o pano: centro.xy, meia-largura, meia-altura
uniform vec2 uEstadoCartao;      // presença, mouse em cima (0..1)
uniform vec4 uOndas;        // idade de cada onda do cartão em segundos (<0: vaga livre)
uniform float uAnelChoque;     // qual das ondas é a de choque (-1: nenhuma)
uniform float uRevelacao;        // segundos desde a revelação da cor (<0: tudo preto)
uniform float uChoque;         // onda de choque do "Continuar com Google" (0..1, decai em ~1,2 s)
out vec4 corSaida;

${GLSL_TECIDO}
${GLSL_ESPECTRO}

// Dobras longas na diagonal, que respiram devagar.
float dobras(vec2 d, float t) {
  return .55 * sin(d.x * 2.6 + .9 * sin(d.y * 1.3 + t * .19) + t * .16)
       + .28 * sin(d.x * 4.9 - d.y * .8 + 1.7 - t * .12)
       + .14 * sin(d.x * 9.1 + d.y * .5 + 4.1 + t * .23);
}

// Distância com sinal até um retângulo de cantos arredondados (negativa dentro).
float distRetanguloArredondado(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}

// Preço de fechamento do candle i num gráfico: um passeio suave entre 0 e 1.
float preco(float i, float semente) {
  return ruido1(i * .17 + semente * 37., semente) * .58 + ruido1(i * .93 + semente * 11., semente + 5.) * .42;
}

const vec3 FUNDO = vec3(.018, .019, .022);      // preto fosco
const vec3 VERDE = vec3(.10, .95, .52);       // verde saturado
const vec3 VERMELHO = vec3(1., .18, .30);          // vermelho saturado
const vec3 MEDIA = vec3(.92, .77, .5);      // --ema-rapida #ebc480
// Inclinação dos gráficos: o eixo do tempo desce da esquerda para a direita, em "\".
const float INCLINACAO_GRAFICO = -.55;                // radianos (~32°)
const vec2 EIXO = vec2(cos(INCLINACAO_GRAFICO), sin(INCLINACAO_GRAFICO));
const vec2 NORMAL = vec2(-EIXO.y, EIXO.x);

void main() {
  vec2 fragmento = gl_FragCoord.xy;
  vec2 p = (fragmento - .5 * uResolucao) / uResolucao.y;
  float proporcao = uResolucao.x / uResolucao.y, t = uTempo, I = uIntensidade;
  float px = 1. / uAlturaCss;                  // um pixel CSS no espaço do shader
  const float c = ROT_C, s = ROT_S;
  // O cartão sobre o pano: distância com sinal até a borda dele (negativa dentro).
  float presenca = uEstadoCartao.x, pairando = uEstadoCartao.y;
  vec2 cp = p - uCartao.xy;
  float raio = 20. * px;
  float sd = distRetanguloArredondado(cp, uCartao.zw, raio);
  // Rajada de prisma, só na primeira passada do mouse pelo cartão: a tela começa preta e uma faixa
  // de arco-íris sai do cartão e varre a tela em ~1 s, deixando a cor atrás dela. O pano nunca para
  // de ondular: a troca entre liso e ondulado dava tontura.
  float atingido = uRevelacao < 0. ? -1. : uRevelacao * .988 - sd;   // >0: a rajada já passou por aqui
  float revelado = smoothstep(-.02, .1, atingido);
  vec2 w = deformar(p, t);
  // Coordenada fixa do tecido (para as dobras e a trama) e a da estampa, girada em "\" e
  // ondulando junto com o pano.
  vec2 d = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) + .55 * w;
  vec2 q = p + .32 * w;
  vec2 g = vec2(dot(q, EIXO), dot(q, NORMAL));

  float h = dobras(d, t);
  vec2 gq = vec2(dobras(d + vec2(.004, 0.), t) - h, dobras(d + vec2(0., .004), t) - h) / .004;
  vec2 gp = vec2(c * gq.x - s * gq.y, s * gq.x + c * gq.y);

  // O cartão está pousado sobre o pano: as dobras afundam num vinco que contorna a borda e,
  // a cada entrada do mouse, uma onda de relevo sai da borda e corre pelo tecido (a primeira logo
  // atrás da rajada de prisma). As ondas anteriores seguem correndo até se apagarem.
  vec2 ex = vec2(2. * px, 0.);
  vec2 paraFora = normalize(vec2(distRetanguloArredondado(cp + ex, uCartao.zw, raio) - distRetanguloArredondado(cp - ex, uCartao.zw, raio),
                                distRetanguloArredondado(cp + ex.yx, uCartao.zw, raio) - distRetanguloArredondado(cp - ex.yx, uCartao.zw, raio)) + 1e-6);
  float distFora = max(sd, 0.);
  float queda = .055 + .02 * pairando;
  float vale = exp(-distFora / queda) * presenca;
  float profundidade = .1 + .06 * pairando;
  h -= vale * profundidade;
  gp += paraFora * vale * profundidade / queda;
  float choque = 0.;
  for (int r = 0; r < 4; r++) {
    float idade = uOndas[r];
    if (idade < 0.) continue;
    // Na onda de choque a frente corre mais rápido e sobe mais alto. A curva do choque cai devagar
    // o bastante para a frente nunca voltar atrás.
    float forcaChoque = float(r) == uAnelChoque ? uChoque : 0.;
    float anel = sd - idade * (.38 + .55 * forcaChoque), largura = .018 + idade * .01 + .02 * forcaChoque;
    float amplitude = .085 * (1. + 2. * forcaChoque) * exp(-idade * 1.6) * smoothstep(0., .06, idade) * presenca;
    float relevo = exp(-anel * anel / (largura * largura)) * step(0., sd);
    h += relevo * amplitude;
    gp += paraFora * relevo * amplitude * (-2. * anel / (largura * largura));
    choque += relevo * forcaChoque;
  }
  vec3 N = normalize(vec3(-gp * .13, 1.));

  vec2 lp = vec2((uLuz.x - .5) * proporcao, .5 - uLuz.y);
  vec2 paraLuz = lp - p;
  vec3 L = normalize(vec3((uLuz - .5) * vec2(1.25, -1.25), 1.));
  vec3 H = normalize(L + vec3(0., 0., 1.));
  float ndh = max(dot(N, H), 0.), ndl = max(dot(N, L), 0.);
  float atenuacao = mix(.7, .4 + .6 / (1. + 1.4 * dot(paraLuz, paraLuz)), uHolofote);
  float brilho = pow(ndh, 34.), especular = pow(ndh, 160.);
  float iluminado = clamp(pow(ndh, 10.) * atenuacao * 1.2, 0., 1.);

  float filme = fbm(d * .9 + vec2(t * .02, -t * .015));
  float k = filme * 1.6 + (1. - N.z) * 5.5 + h * .3 + (1. - ndh) * 4.;
  vec3 iridescencia = espectro(k);

  // Trama de sarja: fios finos (~4px) em duas direções, com a diagonal típica do tecido.
  // Some com suavidade quando a resolução não comporta o fio.
  vec2 tw = d / (4. * px);
  float fioUrdidura = .5 + .5 * sin(6.2832 * (tw.x + floor(tw.y) * .25));
  float fioTrama = .5 + .5 * sin(6.2832 * tw.y);
  float tecelagem = mix(fioUrdidura, fioTrama, step(.5, fract(tw.x * .5 + tw.y * .5)));
  tecelagem = mix(.5, tecelagem, 1. - smoothstep(.35, .6, length(fwidth(tw))));

  // Preto fosco: mais escuro nos vincos, a trama aparece onde a luz bate.
  vec3 cor = FUNDO * (.7 + .55 * ndl * atenuacao) * (.75 + .25 * smoothstep(-.8, .8, h));
  cor *= .74 + .52 * tecelagem * (.4 + .6 * iluminado);
  // Reflexo estreito, quase prata, com só um toque de filme fino.
  vec3 prata = mix(vec3(.78), iridescencia, .3);
  cor += prata * (brilho * .2 + especular * .3) * atenuacao * I * (.75 + .5 * tecelagem);
  cor += iridescencia * .006 * smoothstep(.2, .9, filme) * I;


  // Teto do tecido: o fundo nunca disputa com o texto.
  // Sombra do cartão no pano, deslocada para longe da luz; mais larga quando ele sobe.
  vec2 longe = normalize(uCartao.xy - lp + 1e-5);
  float elevacao = .012 + .018 * pairando;
  float distSombra = distRetanguloArredondado(cp - longe * elevacao, uCartao.zw, raio);
  float sombra = (1. - smoothstep(-.01, .05 + .05 * pairando, distSombra)) * presenca;
  cor *= 1. - .6 * sombra;
  // Com o mouse em cima, a luz do vidro vaza para o tecido logo além da borda.
  float vazamento = exp(-distFora / (.035 + .03 * pairando)) * step(0., sd) * pairando * presenca;
  cor += prata * vazamento * (.03 + .05 * iluminado) * I;

  float luminancia = dot(cor, vec3(.2126, .7152, .0722)), teto = mix(.05, .13, I * I);
  cor *= luminancia > teto ? (teto + (luminancia - teto) * .2) / luminancia : 1.;

  // Gráficos de candles: cada faixa é um gráfico com semente e velocidade próprias, rolando
  // ao longo do eixo inclinado. Tamanho em pixels estável: ~26px por candle e ~240px por faixa.
  float faixas = max(3., uAlturaCss / 240.);
  float by = g.y * faixas, faixa = floor(by), fy = fract(by);
  float semente = hash(vec2(faixa, 3.)) * 40. + faixa;
  float velocidade = .55 + .5 * hash(vec2(faixa, 11.));
  float x = g.x * (uAlturaCss / 26.) + t * velocidade + semente * 13.;
  float i = floor(x), fx = fract(x), hx = abs(fx - .5);
  // Todas as faixas têm gráfico, de ponta a ponta; só a borda de cada faixa esmaece.
  float mascara = smoothstep(.04, .14, fy) * smoothstep(.96, .86, fy);

  float abertura = preco(i - 1., semente), fechamento = preco(i, semente);
  float topo = max(abertura, fechamento), base = min(abertura, fechamento);
  float meio = .5 * (topo + base), meioCorpo = max(.5 * (topo - base), .006);
  // Preço para a altura dentro da faixa, com margem em cima e embaixo.
  float py = (fy - .16) / .68;
  // Largura do antisserrilhado a partir de coordenadas contínuas: fwidth(py) estoura na borda
  // da faixa, onde fract() salta de 1 para 0, e o contorno do candle sob o cursor vazava ali.
  float ax = fwidth(x) + 1e-4, ay = fwidth(by) / .68 + 1e-4;
  float corpo = (1. - smoothstep(.27 - ax, .27 + ax, hx)) * (1. - smoothstep(-ay, ay, abs(py - meio) - meioCorpo));
  float candle = corpo;
  vec3 tom = mix(fechamento >= abertura ? VERDE : VERMELHO, iridescencia, .05);

  // Média móvel: a parte lenta do preço, como uma linha fina sobre os candles.
  float mediaMovel = ruido1((x - .5) * .17 + semente * 37., semente) * .58 + .21;
  float dv = py - mediaMovel;
  float linhaMedia = 1. - smoothstep(0., fwidth(dv) * 1.3 + 1e-4, abs(dv));

  // Os candles são impressos no tecido: herdam a trama e acendem onde a luz passa.
  // Perto do cartão, com o mouse em cima, os candles acendem como se pegassem a luz dele.
  float pertoCartao = exp(-distFora / .16) * step(0., sd) * pairando * presenca;
  float exibido = mascara * I * (.8 + .35 * tecelagem) * (1. + 1.3 * pertoCartao);
  cor += tom * candle * exibido * (.11 + .40 * iluminado + .16 * brilho * atenuacao);
  vec3 tomMedia = mix(MEDIA, iridescencia, .25);
  cor += tomMedia * linhaMedia * exibido * (.03 + .16 * iluminado) * (1. - candle * .7);

  // Mira de gráfico: duas linhas tracejadas impressas no pano, uma no eixo do tempo e outra
  // no do preço, cruzando no cursor; o candle debaixo dele ganha brilho e contorno.
  float mira = uCursor.z * (1. - pairando) * I;
  if (mira > .001) {
    vec2 cq = uCursor.xy + .32 * deformar(uCursor.xy, t);
    vec2 gc = vec2(dot(cq, EIXO), dot(cq, NORMAL));
    vec2 gw = fwidth(g) + 1e-5;
    float alcance = exp(-length(p - uCursor.xy) / .7);
    float aoLongoTempo = (1. - smoothstep(.5 * px, .5 * px + gw.y, abs(g.y - gc.y))) * step(.5, fract(g.x / (6. * px)));
    float aoLongoPreco = (1. - smoothstep(.5 * px, .5 * px + gw.x, abs(g.x - gc.x))) * step(.5, fract(g.y / (6. * px)));
    float anel = 1. - smoothstep(.6 * px, .6 * px + max(gw.x, gw.y), abs(length(g - gc) - 4. * px));
    cor += mix(vec3(.95), iridescencia, .12) * (max(aoLongoTempo, aoLongoPreco) * alcance * .34 + anel * .7) * mira;

    float faixaC = floor(gc.y * faixas);
    float sementeC = hash(vec2(faixaC, 3.)) * 40. + faixaC;
    float xC = gc.x * (uAlturaCss / 26.) + t * (.55 + .5 * hash(vec2(faixaC, 11.))) + sementeC * 13.;
    float escolhido = (1. - step(.5, abs(faixa - faixaC))) * (1. - step(.5, abs(i - floor(xC)))) * mira;
    float externo = (1. - smoothstep(.27 + 2. * ax, .27 + 3. * ax, hx)) * (1. - smoothstep(2. * ay, 3. * ay, abs(py - meio) - meioCorpo));
    float contorno = max(externo - corpo, 0.);
    cor += tom * candle * escolhido * (.18 + .3 * iluminado) + mix(vec3(.9), tom, .5) * contorno * escolhido * .35;
  }

  // Onda de choque: a frente acende em filme fino por cima de tudo, acima do teto de luz.
  cor += iridescencia * choque * presenca * .22;
  // A faixa da rajada de prisma, também acima do teto: verde e ciano na frente, até vermelho e âmbar
  // no fim, com a irregularidade do filme fino; some depois que já saiu da tela. Fica fora da máscara
  // da revelação: corre na frente do preto e deixa a cor atrás.
  vec3 prisma = vec3(0.);
  if (uRevelacao >= 0. && uRevelacao < 2.2) {
    float r = atingido / .16;                       // 0 na frente, 1 no fim da faixa
    float varredura = smoothstep(-.15, 0., r) * (1. - smoothstep(.3, 1., r)) * step(0., sd);
    float esmaecimento = (1. - smoothstep(1.2, 2.2, uRevelacao)) * presenca;
    prisma = espectro(r * .85 + filme * .15) * varredura * esmaecimento * (.18 + .14 * iluminado) * I;
  }
  cor = cor * revelado + prisma;

  float vinheta = smoothstep(1.35, .15, length(p * vec2(.8, 1.)));
  cor *= .62 + .38 * vinheta;

  // Grão de filme, renovado 24 vezes por segundo.
  vec2 gs = fragmento + floor(t * 24.) * vec2(17.13, 31.71);
  float grao = hash(gs) - .5, grao2 = hash(gs + 7.31) - .5;
  cor = max(cor * (1. + grao2 * .22) + grao * .012 * revelado, 0.);
  corSaida = vec4(cor, 1.);
}`

export const UNIFORMES = ['uResolucao', 'uAlturaCss', 'uTempo', 'uLuz', 'uIntensidade', 'uHolofote', 'uCursor', 'uCartao', 'uEstadoCartao', 'uOndas', 'uAnelChoque', 'uChoque', 'uRevelacao'] as const
