// Shaders do fundo: o tecido holográfico do slides-prova (dobras, brilho de filme fino, luz que segue
// o mouse), mas com gráficos de candles impressos no lugar do halftone, das listras e dos rebites.
// Cada faixa do tecido é um gráfico que rola da direita para a esquerda o tempo todo.

// Cores de filme fino vistas no tecido, em ordem ao longo do ciclo (de holo-spectrum.js).
const SPECTRUM_GLSL = /* glsl */ `
vec3 spectrum(float k) {
  float x = fract(k) * 7.0;
  float f = smoothstep(0.0, 1.0, fract(x));
  vec3 c0 = vec3(.62, .95, .24), c1 = vec3(.16, .86, .55), c2 = vec3(.15, .80, .95);
  vec3 c3 = vec3(.20, .38, 1.0), c4 = vec3(.58, .32, 1.0), c5 = vec3(1.0, .16, .30), c6 = vec3(1.0, .74, .22);
  vec3 a = x < 1.0 ? c0 : x < 2.0 ? c1 : x < 3.0 ? c2 : x < 4.0 ? c3 : x < 5.0 ? c4 : x < 6.0 ? c5 : c6;
  vec3 b = x < 1.0 ? c1 : x < 2.0 ? c2 : x < 3.0 ? c3 : x < 4.0 ? c4 : x < 5.0 ? c5 : x < 6.0 ? c6 : c0;
  return mix(a, b, f);
}`

// Ruído e a deformação lenta do tecido.
const CLOTH_GLSL = /* glsl */ `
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
vec2 warp(vec2 p, float t) {
  return vec2(fbm(p * 1.15 + vec2(0., t * .035)), fbm(p * 1.15 + vec2(5.2, 1.3) - vec2(t * .028, 0.))) - .5;
}`

export const VERTEX = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0., 1.); }`

export const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uCssHeight;
uniform float uTime;
uniform vec2 uLight;
uniform float uIntensity;
uniform vec3 uPress;          // centro.xy, força
out vec4 outColor;

${CLOTH_GLSL}
${SPECTRUM_GLSL}

// Dobras longas na diagonal, que respiram devagar.
float folds(vec2 d, float t) {
  return .55 * sin(d.x * 2.6 + .9 * sin(d.y * 1.3 + t * .19) + t * .16)
       + .28 * sin(d.x * 4.9 - d.y * .8 + 1.7 - t * .12)
       + .14 * sin(d.x * 9.1 + d.y * .5 + 4.1 + t * .23);
}

// Preço de fechamento do candle i num gráfico: um passeio suave entre 0 e 1.
float price(float i, float seed) {
  return noise1(i * .17 + seed * 37., seed) * .68 + noise1(i * .61 + seed * 11., seed + 5.) * .32;
}

const vec3 BG = vec3(.063, .071, .094);      // --bg #101218
const vec3 GREEN = vec3(.47, .855, .69);      // --green #78dab0
const vec3 RED = vec3(1., .604, .651);        // --red #ff9aa6
const vec3 AVERAGE = vec3(.92, .77, .5);      // --ema-fast #ebc480

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - .5 * uResolution) / uResolution.y;
  float aspect = uResolution.x / uResolution.y, t = uTime, I = uIntensity;
  const float c = ROT_C, s = ROT_S;
  vec2 w = warp(p, t);
  // Coordenada fixa do tecido (girada, para as dobras) e a da estampa (reta, para os gráficos
  // ficarem na horizontal, mas ondulando junto com o pano).
  vec2 d = vec2(c * p.x + s * p.y, -s * p.x + c * p.y) + .55 * w;
  vec2 q = p + .32 * w;

  float h = folds(d, t);
  vec2 gq = vec2(folds(d + vec2(.004, 0.), t) - h, folds(d + vec2(0., .004), t) - h) / .004;
  vec2 gp = vec2(c * gq.x - s * gq.y, s * gq.x + c * gq.y);

  // O cursor em movimento afunda uma covinha rasa nas dobras.
  if (uPress.z > .001) {
    vec2 v = p - uPress.xy;
    float sg = .08, e = exp(-dot(v, v) / (sg * sg)) * uPress.z;
    h -= e * .5;
    gp += 2. * .19 * e * v / (sg * sg);
  }
  vec3 N = normalize(vec3(-gp * .13, 1.));

  vec2 lp = vec2((uLight.x - .5) * aspect, .5 - uLight.y);
  vec2 toLight = lp - p;
  vec3 L = normalize(vec3((uLight - .5) * vec2(1.25, -1.25), 1.));
  vec3 H = normalize(L + vec3(0., 0., 1.));
  float ndh = max(dot(N, H), 0.), ndl = max(dot(N, L), 0.);
  float falloff = .4 + .6 / (1. + 1.4 * dot(toLight, toLight));
  float sheen = pow(ndh, 34.), spec = pow(ndh, 160.);

  float film = fbm(d * .9 + vec2(t * .02, -t * .015));
  float k = film * 1.6 + (1. - N.z) * 5.5 + h * .3 + (1. - ndh) * 4.;
  vec3 irid = spectrum(k);

  // Base esfumaçada: o fundo do próprio app, mais escuro nos vincos.
  vec3 col = BG * (.72 + .5 * ndl * falloff) * (.78 + .22 * smoothstep(-.8, .8, h));
  col += irid * (.022 + .022 * h) * I;
  col += irid * (sheen * .28 + spec * .32) * falloff * I;
  col += vec3(spec * .07 * falloff * I);

  float lit = clamp(pow(ndh, 10.) * falloff * 1.2, 0., 1.);

  // Gráficos de candles: cada faixa é um gráfico com semente e velocidade próprias, rolando
  // para a esquerda. Tamanho em pixels estável: ~22px por candle e ~210px por faixa.
  float bands = max(3., uCssHeight / 210.);
  float by = q.y * bands, band = floor(by), fy = fract(by);
  float seed = hash(vec2(band, 3.)) * 40. + band;
  float speed = .55 + .5 * hash(vec2(band, 11.));
  float x = q.x * (uCssHeight / 22.) + t * speed + seed * 13.;
  float i = floor(x), fx = fract(x), hx = abs(fx - .5);
  float present = step(.18, hash(vec2(band, 7.)));
  // Trechos do gráfico surgem e somem ao longo do comprimento, e rolam junto com ele.
  float gate = smoothstep(.2, .48, noise1(x * .035, seed + 2.)) * smoothstep(.04, .14, fy) * smoothstep(.96, .86, fy);
  float patchMask = smoothstep(.22, .5, fbm(d * 1.4 + vec2(3.1, t * .01)));

  float open = price(i - 1., seed), close = price(i, seed);
  float top = max(open, close), bottom = min(open, close);
  float mid = .5 * (top + bottom), bodyHalf = max(.5 * (top - bottom), .006);
  float high = top + .015 + .06 * hash(vec2(i, seed + 1.));
  float low = bottom - .015 - .06 * hash(vec2(i, seed + 4.));
  // Preço para a altura dentro da faixa, com margem em cima e embaixo.
  float py = (fy - .16) / .68;
  float ax = fwidth(x) + 1e-4, ay = fwidth(py) + 1e-4;
  float body = (1. - smoothstep(.27 - ax, .27 + ax, hx)) * (1. - smoothstep(-ay, ay, abs(py - mid) - bodyHalf));
  float hw = ax * .6;
  float wick = (1. - smoothstep(hw, hw + ax, hx)) * (1. - smoothstep(-ay, ay, max(low - py, py - high)));
  float candle = max(body, wick * .8);
  vec3 tone = mix(close >= open ? GREEN : RED, irid, .3);

  // Média móvel: a parte lenta do preço, como uma linha fina sobre os candles.
  float avg = noise1((x - .5) * .17 + seed * 37., seed) * .68 + .16;
  float dv = py - avg;
  float average = 1. - smoothstep(0., fwidth(dv) * 1.3 + 1e-4, abs(dv));

  float shown = present * gate * patchMask * I;
  col += tone * candle * shown * (.1 + .45 * lit + .2 * sheen * falloff);
  col += mix(AVERAGE, irid, .35) * average * shown * (.035 + .2 * lit) * (1. - candle * .7);

  // Texto legível: teto suave de brilho, que sobe com a intensidade da tela.
  float lum = dot(col, vec3(.2126, .7152, .0722)), cap = mix(.11, .25, I * I);
  col *= lum > cap ? (cap + (lum - cap) * .25) / lum : 1.;

  float vig = smoothstep(1.3, .2, length(p * vec2(.8, 1.)));
  col *= .74 + .26 * vig;
  col += (hash(frag + fract(t) * 61.) - .5) / 255.;
  outColor = vec4(col, 1.);
}`

export const UNIFORMS = ['uResolution', 'uCssHeight', 'uTime', 'uLight', 'uIntensity', 'uPress'] as const
