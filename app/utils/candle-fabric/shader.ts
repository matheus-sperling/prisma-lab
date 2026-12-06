// Shaders do fundo: o tecido do slides-prova em preto fosco (dobras, trama de sarja, grão de filme,
// reflexo estreito, lente ASCII no mouse), com gráficos de candles impressos no lugar do halftone, das
// listras e dos rebites. Cada faixa é um gráfico inclinado em "\" que rola o tempo todo.

import { LENS_CELL_PX, LENS_FADE_SECONDS, LENS_RADIUS_PX, MAX_CURSOR_SPEED } from './model'

const glslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

// Cores de filme fino vistas no tecido, em ordem ao longo do ciclo (de holo-spectrum.js).
const GLSL_SPECTRUM = /* glsl */ `
vec3 spectrum(float k) {
  float x = fract(k) * 7.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  vec3 c0 = vec3(.62, .95, .24), c1 = vec3(.16, .86, .55), c2 = vec3(.15, .80, .95);
  vec3 c3 = vec3(.20, .38, 1.0), c4 = vec3(.58, .32, 1.0), c5 = vec3(1.0, .16, .30), c6 = vec3(1.0, .74, .22);
  vec3 a = x < 1.0 ? c0 : x < 2.0 ? c1 : x < 3.0 ? c2 : x < 4.0 ? c3 : x < 5.0 ? c4 : x < 6.0 ? c5 : c6;
  vec3 b = x < 1.0 ? c1 : x < 2.0 ? c2 : x < 3.0 ? c3 : x < 4.0 ? c4 : x < 5.0 ? c5 : x < 6.0 ? c6 : c0;
  return mix(a, b, f);
}`

// Ruído e a deformação lenta do tecido. Também vai para o fundo ASCII da landing (GLSL 1 e 3).
export const GLSL_FABRIC = /* glsl */ `
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
// Ruído suave de uma dimensão, com uma semente por gráfico.
float noise1(float x, float s) {
  float i = floor(x), f = fract(x);
  return mix(hash(vec2(i, s)), hash(vec2(i + 1., s)), f * f * (3. - 2. * f));
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p; a *= .5; }
  return v;
}
const float ROT_C = .82, ROT_S = .57;
vec2 deform(vec2 p, float t) {
  return vec2(fbm(p * 1.15 + vec2(0., t * .035)), fbm(p * 1.15 + vec2(5.2, 1.3) - vec2(t * .028, 0.))) - .5;
}`

// Gráfico de candles e glifos ASCII, compartilhados com o fundo da cena da landing. Só funções puras
// (sem fwidth, out nem uniforms), para compilar tanto no GLSL ES 3.00 daqui quanto no GLSL 1 do three.
// Dependem de hash e noise1 (GLSL_FABRIC).
export const GLSL_CANDLE_CHART = /* glsl */ `
const vec3 GREEN = vec3(.10, .95, .52);       // verde saturado
const vec3 RED = vec3(1., .18, .30);          // vermelho saturado
const vec3 EMA_COLOR = vec3(.92, .77, .5);      // --fast-ema #ebc480
// Inclinação dos gráficos: o eixo do tempo desce da esquerda para a direita, em "\\".
const float CHART_TILT = -.55;                // radianos (~32°)
const vec2 AXIS = vec2(cos(CHART_TILT), sin(CHART_TILT));
const vec2 NORMAL = vec2(-AXIS.y, AXIS.x);

// Preço de fechamento do candle i num gráfico: um passeio suave entre 0 e 1.
float price(float i, float seed) {
  return noise1(i * .17 + seed * 37., seed) * .58 + noise1(i * .93 + seed * 11., seed + 5.) * .42;
}

// O candle (ou a média móvel) que cobre um ponto da estampa, sem derivadas: a lente chama isto
// dentro de um desvio e para várias células; o fundo ASCII da landing, uma vez por célula.
// Devolve a cor e quanto o ponto está coberto (0..1).
vec4 sampleChart(vec2 g, float t, float cssHeight) {
  float bands = max(3., cssHeight / 240.);
  float by = g.y * bands, band = floor(by), fy = fract(by);
  float seed = hash(vec2(band, 3.)) * 40. + band;
  float speed = .55 + .5 * hash(vec2(band, 11.));
  float x = g.x * (cssHeight / 26.) + t * speed + seed * 13.;
  float i = floor(x), hx = abs(fract(x) - .5);
  float mask = smoothstep(.04, .14, fy) * smoothstep(.96, .86, fy);
  float open = price(i - 1., seed), close = price(i, seed);
  float top = max(open, close), base = min(open, close);
  float middle = .5 * (top + base), bodyMiddle = max(.5 * (top - base), .006);
  float py = (fy - .16) / .68;
  float body = (1. - smoothstep(.25, .32, hx)) * (1. - smoothstep(-.02, .02, abs(py - middle) - bodyMiddle));
  float movingAverage = noise1((x - .5) * .17 + seed * 37., seed) * .58 + .21;
  float averageLine = (1. - smoothstep(.015, .04, abs(py - movingAverage))) * (1. - body);
  vec3 tone = (close >= open ? GREEN : RED) * body + EMA_COLOR * averageLine;
  return vec4(tone, max(body, averageLine * .7) * mask);
}
`

export const GLSL_GLYPH = /* glsl */ `
// Distância até um traço de meio-comprimento h que passa pelo centro na direção u.
float strokeDistance(vec2 q, vec2 u, float h) {
  return length(q - u * clamp(dot(q, u), -h, h));
}

// Glifo da lente em coordenadas da célula (-0,5 a 0,5). Pouca energia: ponto cujo raio segue o
// brilho. Muita energia: caractere de traços na direção do fluxo (- / | \), e + ou * no centro.
float glyphCoverage(vec2 q, float coverage, float energy, vec2 flow, float aa) {
  if (energy < .42) {
    float radius = .07 + .27 * coverage + .08 * energy;
    return 1. - smoothstep(-aa, aa, length(q) - radius);
  }
  float angle = atan(flow.y, flow.x);
  float snapped = floor(angle / .7854 + .5) * .7854;
  vec2 u = vec2(cos(snapped), sin(snapped));
  float thickness = .055 + .03 * coverage;
  float d = strokeDistance(q, u, .36);
  if (energy > .78) {
    d = min(d, strokeDistance(q, vec2(-u.y, u.x), .36));
    if (energy > .9) d = min(d, strokeDistance(q, vec2(u.x - u.y, u.x + u.y) * .7071, .3));
  }
  return 1. - smoothstep(thickness - aa, thickness + aa, d);
}
`

export const VERTEX_SHADER_SOURCE = /* glsl */ `#version 300 es
in vec2 aPosition;
void main() { gl_Position = vec4(aPosition, 0., 1.); }`

export const FRAGMENT_SHADER_SOURCE = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uCssHeight;
uniform float uTime;
uniform vec2 uLight;
uniform float uIntensity;
uniform float uSpotlight;          // 1: luz concentrada perto de uLight; 0: luz difusa e uniforme
uniform vec3 uCursor;         // cursor.xy, presença da lente (0..1)
uniform vec2 uCursorVelocity; // velocidade suavizada do cursor (alturas de tela por segundo)
uniform vec4 uCard;           // cartão sobre o pano: centro.xy, meia-largura, meia-altura
uniform vec2 uCardState;      // presença, mouse em cima (0..1)
uniform vec4 uRipples;        // idade de cada onda do cartão em segundos (<0: vaga livre)
uniform float uShockwaveRing;     // qual das ondas é a de choque (-1: nenhuma)
uniform float uReveal;        // segundos desde a revelação da cor (<0: tudo preto)
uniform float uShockwave;         // onda de choque do "Continuar com Google" (0..1, decai em ~1,2 s)
out vec4 fragColor;

${GLSL_FABRIC}
${GLSL_SPECTRUM}
${GLSL_CANDLE_CHART}
${GLSL_GLYPH}

// Dobras longas na diagonal, que respiram devagar.
float folds(vec2 d, float t) {
  return .55 * sin(d.x * 2.6 + .9 * sin(d.y * 1.3 + t * .19) + t * .16)
       + .28 * sin(d.x * 4.9 - d.y * .8 + 1.7 - t * .12)
       + .14 * sin(d.x * 9.1 + d.y * .5 + 4.1 + t * .23);
}

// Distância com sinal até um retângulo de cantos arredondados (negativa dentro).
float roundedRectDistance(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}

const vec3 BACKGROUND = vec3(.018, .019, .022);      // preto fosco

const float LENS_RADIUS = ${glslFloat(LENS_RADIUS_PX)};     // pixels CSS
const float LENS_CELL = ${glslFloat(LENS_CELL_PX)};         // pixels CSS
const float LENS_FADE = ${glslFloat(LENS_FADE_SECONDS)};    // segundos
const float MAX_CURSOR_SPEED = ${glslFloat(MAX_CURSOR_SPEED)};

void main() {
  vec2 fragment = gl_FragCoord.xy;
  vec2 p = (fragment - .5 * uResolution) / uResolution.y;
  float proportion = uResolution.x / uResolution.y, t = uTime, I = uIntensity;
  float px = 1. / uCssHeight;                  // um pixel CSS no espaço do shader
  const float c = ROT_C, s = ROT_S;
  // O cartão sobre o pano: distância com sinal até a borda dele (negativa dentro).
  float presence = uCardState.x, isHovering = uCardState.y;
  vec2 cp = p - uCard.xy;
  float radius = 20. * px;
  float sd = roundedRectDistance(cp, uCard.zw, radius);
  // Rajada de prisma, só na primeira passada do mouse pelo cartão: a tela começa preta e uma faixa
  // de arco-íris sai do cartão e varre a tela em ~1 s, deixando a cor atrás dela. O pano nunca para
  // de ondular: a troca entre liso e ondulado dava tontura.
  float revealFront = uReveal < 0. ? -1. : uReveal * .988 - sd;   // >0: a rajada já passou por aqui
  float isRevealed = smoothstep(-.02, .1, revealFront);
  vec2 w = deform(p, t);
  // Coordenada fixa do tecido (para as dobras e a trama) e a da estampa, girada em "\" e
  // ondulando junto com o pano.
  vec2 d = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) + .55 * w;
  vec2 q = p + .32 * w;
  vec2 g = vec2(dot(q, AXIS), dot(q, NORMAL));

  float h = folds(d, t);
  vec2 gq = vec2(folds(d + vec2(.004, 0.), t) - h, folds(d + vec2(0., .004), t) - h) / .004;
  vec2 gp = vec2(c * gq.x - s * gq.y, s * gq.x + c * gq.y);

  // O cartão está pousado sobre o pano: as dobras afundam num vinco que contorna a borda e,
  // a cada entrada do mouse, uma onda de relevo sai da borda e corre pelo tecido (a primeira logo
  // atrás da rajada de prisma). As ondas anteriores seguem correndo até se apagarem.
  vec2 ex = vec2(2. * px, 0.);
  vec2 outward = normalize(vec2(roundedRectDistance(cp + ex, uCard.zw, radius) - roundedRectDistance(cp - ex, uCard.zw, radius),
                                roundedRectDistance(cp + ex.yx, uCard.zw, radius) - roundedRectDistance(cp - ex.yx, uCard.zw, radius)) + 1e-6);
  float outsideDistance = max(sd, 0.);
  float falloff = .055 + .02 * isHovering;
  float trough = exp(-outsideDistance / falloff) * presence;
  float depth = .1 + .06 * isHovering;
  h -= trough * depth;
  gp += outward * trough * depth / falloff;
  float shockwave = 0.;
  for (int r = 0; r < 4; r++) {
    float age = uRipples[r];
    if (age < 0.) continue;
    // Na onda de choque a frente corre mais rápido e sobe mais alto. A curva do choque cai devagar
    // o bastante para a frente nunca voltar atrás.
    float shockwaveStrength = float(r) == uShockwaveRing ? uShockwave : 0.;
    float ring = sd - age * (.38 + .55 * shockwaveStrength), width = .018 + age * .01 + .02 * shockwaveStrength;
    float amplitude = .085 * (1. + 2. * shockwaveStrength) * exp(-age * 1.6) * smoothstep(0., .06, age) * presence;
    float relief = exp(-ring * ring / (width * width)) * step(0., sd);
    h += relief * amplitude;
    gp += outward * relief * amplitude * (-2. * ring / (width * width));
    shockwave += relief * shockwaveStrength;
  }
  vec3 N = normalize(vec3(-gp * .13, 1.));

  vec2 lp = vec2((uLight.x - .5) * proportion, .5 - uLight.y);
  vec2 toLight = lp - p;
  vec3 L = normalize(vec3((uLight - .5) * vec2(1.25, -1.25), 1.));
  vec3 H = normalize(L + vec3(0., 0., 1.));
  float ndh = max(dot(N, H), 0.), ndl = max(dot(N, L), 0.);
  float attenuation = mix(.7, .4 + .6 / (1. + 1.4 * dot(toLight, toLight)), uSpotlight);
  float glow = pow(ndh, 34.), specular = pow(ndh, 160.);
  float lit = clamp(pow(ndh, 10.) * attenuation * 1.2, 0., 1.);

  float film = fbm(d * .9 + vec2(t * .02, -t * .015));
  float k = film * 1.6 + (1. - N.z) * 5.5 + h * .3 + (1. - ndh) * 4.;
  vec3 iridescence = spectrum(k);

  // Trama de sarja: fios finos (~4px) em duas direções, com a diagonal típica do tecido.
  // Some com suavidade quando a resolução não comporta o fio.
  vec2 tw = d / (4. * px);
  float warpThread = .5 + .5 * sin(6.2832 * (tw.x + floor(tw.y) * .25));
  float weftThread = .5 + .5 * sin(6.2832 * tw.y);
  float weave = mix(warpThread, weftThread, step(.5, fract(tw.x * .5 + tw.y * .5)));
  weave = mix(.5, weave, 1. - smoothstep(.35, .6, length(fwidth(tw))));

  // Preto fosco: mais escuro nos vincos, a trama aparece onde a luz bate.
  vec3 color = BACKGROUND * (.7 + .55 * ndl * attenuation) * (.75 + .25 * smoothstep(-.8, .8, h));
  color *= .74 + .52 * weave * (.4 + .6 * lit);
  // Reflexo estreito, quase prata, com só um toque de filme fino.
  vec3 silver = mix(vec3(.78), iridescence, .3);
  color += silver * (glow * .2 + specular * .3) * attenuation * I * (.75 + .5 * weave);
  color += iridescence * .006 * smoothstep(.2, .9, film) * I;


  // Teto do tecido: o fundo nunca disputa com o texto.
  // Sombra do cartão no pano, deslocada para longe da luz; mais larga quando ele sobe.
  vec2 far = normalize(uCard.xy - lp + 1e-5);
  float elevation = .012 + .018 * isHovering;
  float shadowDistance = roundedRectDistance(cp - far * elevation, uCard.zw, radius);
  float shadow = (1. - smoothstep(-.01, .05 + .05 * isHovering, shadowDistance)) * presence;
  color *= 1. - .6 * shadow;
  // Com o mouse em cima, a luz do vidro vaza para o tecido logo além da borda.
  float leak = exp(-outsideDistance / (.035 + .03 * isHovering)) * step(0., sd) * isHovering * presence;
  color += silver * leak * (.03 + .05 * lit) * I;

  float luminance = dot(color, vec3(.2126, .7152, .0722)), ceiling = mix(.05, .13, I * I);
  color *= luminance > ceiling ? (ceiling + (luminance - ceiling) * .2) / luminance : 1.;

  // Gráficos de candles: cada faixa é um gráfico com semente e velocidade próprias, rolando
  // ao longo do eixo inclinado. Tamanho em pixels estável: ~26px por candle e ~240px por faixa.
  float bands = max(3., uCssHeight / 240.);
  float by = g.y * bands, band = floor(by), fy = fract(by);
  float seed = hash(vec2(band, 3.)) * 40. + band;
  float speed = .55 + .5 * hash(vec2(band, 11.));
  float x = g.x * (uCssHeight / 26.) + t * speed + seed * 13.;
  float i = floor(x), fx = fract(x), hx = abs(fx - .5);
  // Todas as faixas têm gráfico, de ponta a ponta; só a borda de cada faixa esmaece.
  float mask = smoothstep(.04, .14, fy) * smoothstep(.96, .86, fy);

  float open = price(i - 1., seed), close = price(i, seed);
  float top = max(open, close), base = min(open, close);
  float middle = .5 * (top + base), bodyMiddle = max(.5 * (top - base), .006);
  // Preço para a altura dentro da faixa, com margem em cima e embaixo.
  float py = (fy - .16) / .68;
  // Largura do antisserrilhado a partir de coordenadas contínuas: fwidth(py) estoura na borda
  // da faixa, onde fract() salta de 1 para 0, e o contorno do candle sob o cursor vazava ali.
  float ax = fwidth(x) + 1e-4, ay = fwidth(by) / .68 + 1e-4;
  float body = (1. - smoothstep(.27 - ax, .27 + ax, hx)) * (1. - smoothstep(-ay, ay, abs(py - middle) - bodyMiddle));
  float candle = body;
  vec3 tone = mix(close >= open ? GREEN : RED, iridescence, .05);

  // Média móvel: a parte lenta do preço, como uma linha fina sobre os candles.
  float movingAverage = noise1((x - .5) * .17 + seed * 37., seed) * .58 + .21;
  float dv = py - movingAverage;
  float averageLine = 1. - smoothstep(0., fwidth(dv) * 1.3 + 1e-4, abs(dv));

  // Os candles são impressos no tecido: herdam a trama e acendem onde a luz passa.
  // Perto do cartão, com o mouse em cima, os candles acendem como se pegassem a luz dele.
  float nearCard = exp(-outsideDistance / .16) * step(0., sd) * isHovering * presence;
  float displayed = mask * I * (.8 + .35 * weave) * (1. + 1.3 * nearCard);
  color += tone * candle * displayed * (.11 + .40 * lit + .16 * glow * attenuation);
  vec3 averageTone = mix(EMA_COLOR, iridescence, .25);
  color += averageTone * averageLine * displayed * (.03 + .16 * lit) * (1. - candle * .7);

  // Onda de choque: a frente acende em filme fino por cima de tudo, acima do teto de luz.
  color += iridescence * shockwave * presence * .22;
  // A faixa da rajada de prisma, também acima do teto: verde e ciano na frente, até vermelho e âmbar
  // no fim, com a irregularidade do filme fino; some depois que já saiu da tela. Fica fora da máscara
  // da revelação: corre na frente do preto e deixa a cor atrás.
  vec3 prism = vec3(0.);
  if (uReveal >= 0. && uReveal < 2.2) {
    float r = revealFront / .16;                       // 0 na frente, 1 no fim da faixa
    float sweep = smoothstep(-.15, 0., r) * (1. - smoothstep(.3, 1., r)) * step(0., sd);
    float fade = (1. - smoothstep(1.2, 2.2, uReveal)) * presence;
    prism = spectrum(r * .85 + film * .15) * sweep * fade * (.18 + .14 * lit) * I;
  }
  color = color * isRevealed + prism;

  // Lente ASCII: em volta do cursor o tecido vira uma grade de células. Cada célula é empurrada para
  // longe do cursor e arrastada no sentido do movimento (um rastro); na borda vira ponto, perto do
  // centro e no rastro vira caractere. A cor vem do gráfico sob o centro original da célula.
  float lensStrength = uCursor.z * (1. - isHovering) * smoothstep(0., LENS_FADE, uReveal);
  vec2 toCursor = p - uCursor.xy;
  float lensRadius = LENS_RADIUS * px;
  if (lensStrength > .001 && dot(toCursor, toCursor) < 1.44 * lensRadius * lensRadius) {
    float cell = LENS_CELL * px;
    vec2 flowVelocity = uCursorVelocity / MAX_CURSOR_SPEED;   // 0..1
    float motion = length(flowVelocity);
    float aa = 1.2 * px / cell;
    vec3 glyphs = vec3(0.);
    vec2 home = floor(p / cell);
    // Uma só deformação para a lente inteira: o glifo de cada célula não racha entre duas cores.
    vec2 lensWarp = .32 * deform(uCursor.xy, t);
    for (int j = -1; j <= 1; j++) {
      for (int k = -1; k <= 1; k++) {
        vec2 center = (home + vec2(float(k), float(j)) + .5) * cell;
        vec2 fromCursor = center - uCursor.xy;
        float reach = length(fromCursor);
        float pull = exp(-reach * reach / (.3 * lensRadius * lensRadius));
        vec2 away = fromCursor / max(reach, 1e-5);
        // Deslocamento de no máximo ~1 célula, para bastar olhar as 8 vizinhas.
        vec2 offset = cell * pull * (.5 * away + .45 * flowVelocity);
        float energy = clamp(pull * (.55 + 1.1 * motion), 0., 1.);
        float edge = 1. - smoothstep(.7 * lensRadius, 1.1 * lensRadius, reach);
        vec2 cq = center + lensWarp;
        vec4 chart = sampleChart(vec2(dot(cq, AXIS), dot(cq, NORMAL)), t, uCssHeight);
        vec2 flow = offset + 1e-5 * away;
        float coverage = glyphCoverage((p - center - offset) / cell, chart.a, energy, flow, aa) * edge;
        vec3 ink = mix(vec3(.42, .45, .5) * (.5 + .5 * lit), chart.rgb * 1.5, chart.a);
        ink = mix(ink, mix(vec3(1.), ink, .55), smoothstep(.42, .9, energy));
        glyphs = max(glyphs, ink * coverage);
      }
    }
    float lensMask = lensStrength * (1. - smoothstep(.8 * lensRadius, 1.2 * lensRadius, length(toCursor)));
    // O brilho dos glifos cai com a intensidade ao quadrado: no app (tecido apagado) os pontos ficam
    // discretos como o resto do fundo; no login (tecido aceso) continuam como antes.
    float glyphBrightness = .19 + 1.1 * I * I;
    vec3 lensColor = BACKGROUND * .5 + glyphs * glyphBrightness * mix(vec3(1.), iridescence, .08);
    color = mix(color, lensColor, lensMask);
  }

  float vignette = smoothstep(1.35, .15, length(p * vec2(.8, 1.)));
  color *= .62 + .38 * vignette;

  // Grão de filme, renovado 24 vezes por segundo.
  vec2 gs = fragment + floor(t * 24.) * vec2(17.13, 31.71);
  float grain = hash(gs) - .5, grain2 = hash(gs + 7.31) - .5;
  color = max(color * (1. + grain2 * .22) + grain * .012 * isRevealed, 0.);
  fragColor = vec4(color, 1.);
}`

export const UNIFORM_NAMES = ['uResolution', 'uCssHeight', 'uTime', 'uLight', 'uIntensity', 'uSpotlight', 'uCursor', 'uCursorVelocity', 'uCard', 'uCardState', 'uRipples', 'uShockwaveRing', 'uShockwave', 'uReveal'] as const
