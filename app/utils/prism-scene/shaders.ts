// GLSL da cena da landing: o fundo de névoa, o prisma e o leque do espectro em ASCII (glifos que o
// cursor sopra) e o feixe de luz.
// O feixe e o leque são luz atravessando uma névoa: o brilho é modulado por ruído.
import { GLSL_GLYPH } from '../candle-fabric/shader'

/** Ruído de valor 2D e fbm de 3 oitavas, do feixe e do leque. */
const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 3; octave++) {
    value += amplitude * noise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    amplitude *= 0.5;
  }
  return value;
}
`

/** Plano em tela cheia, desenhado no fundo (profundidade máxima) e antes de tudo. */
export const BACKDROP_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

/**
 * Ruído do fundo: gradiente (Perlin 2D, interpolação quíntica) em vez do ruído de valor, e cada
 * oitava girada. Num degradê de poucos tons de preto, o ruído de valor deixava platôs presos à grade
 * dos eixos, que apareciam como quadrados; o gradiente girado não tem direção preferida.
 */
const BACKDROP_NOISE = /* glsl */ `
vec2 getGradient(vec2 cell) {
  float angle = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453) * 6.28318;
  return vec2(cos(angle), sin(angle));
}
float gradientNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float bottom = mix(dot(getGradient(i), f), dot(getGradient(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x);
  float top = mix(dot(getGradient(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(getGradient(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x);
  return 0.5 + 0.7 * mix(bottom, top, u.y);
}
// Giro de ~37° entre oitavas: nenhuma camada fica alinhada aos eixos da tela.
const mat2 OCTAVE_ROTATION = mat2(0.8, 0.6, -0.6, 0.8);
float smoothFbm(vec2 p) {
  float value = 0.65 * gradientNoise(p);
  p = OCTAVE_ROTATION * p * 2.03 + vec2(17.0, 9.0);
  value += 0.35 * gradientNoise(p);
  return value;
}
`

/**
 * Pontilhado de 8 bits: ruído intercalado (Jimenez) mais um hash sem sin (Hoskins), dois ruídos
 * independentes por pixel. A soma dá a forma triangular, de -1 a +1 degrau de cor, que some com os
 * degraus entre tons de preto vizinhos em vez de deixar platôs (faixas, anéis).
 */
const DITHER = /* glsl */ `
float getInterleavedNoise(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
float getPixelHash(vec2 pixel) {
  vec3 p3 = fract(vec3(pixel.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float getDither(vec2 pixel) {
  return (getInterleavedNoise(pixel) + getPixelHash(pixel) - 1.0) / 255.0;
}
`

/**
 * Fundo de névoa escura: duas camadas de fumaça lenta e larga sobre o quase preto, acesas onde a luz
 * entra no prisma (uLight, em 0..1 da tela) e apagando nas bordas. Fica contido para o prisma em
 * ASCII ser o destaque e o texto ler bem. uTime fica parado com "reduzir movimento".
 */
export const FOG_BACKDROP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uLight;
varying vec2 vUv;
${BACKDROP_NOISE}
${DITHER}
void main() {
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = OCTAVE_ROTATION * (vUv * aspect);
  float near = smoothFbm(p * 1.4 + vec2(uTime * 0.03, -uTime * 0.02));
  float far = smoothFbm(p * 0.7 - vec2(uTime * 0.012, uTime * 0.008) + near * 0.6);
  float smoke = near * 0.45 + far * 0.55;
  float glow = exp(-2.6 * length((vUv - uLight) * aspect));
  float halo = exp(-9.0 * length((vUv - uLight) * aspect));
  vec2 centered = vUv - 0.5;
  float vignette = smoothstep(1.0, 0.25, length(centered * vec2(1.1, 1.0)));
  // O fundo fica no preto da página (#07080a): a fumaça só aparece perto da luz, sem acinzentar a tela.
  vec3 base = vec3(0.027, 0.031, 0.039);
  vec3 mist = vec3(0.022, 0.024, 0.026) * smoke * vignette;
  vec3 light = vec3(0.05, 0.053, 0.05) * glow * (0.4 + 0.8 * smoke) + vec3(0.025) * halo;
  gl_FragColor = vec4(base + mist + light + getDither(gl_FragCoord.xy), 1.0);
}
`

/**
 * Véu que escurece o lado do texto, desenhado por último sobre a cena (mistura pré-multiplicada:
 * cor + destino × (1 − alfa)). Antes era um degradê em CSS por cima do canvas: a composição em
 * 8 bits espremia os poucos tons de preto do fundo e apagava o pontilhado, e a luz ganhava anéis.
 * Aqui a mistura sai de uma vez só, já com pontilhado. Mesmos degradês do CSS (.landing-veil):
 * da esquerda e de baixo mais um escurecimento geral; no celular (uIsNarrow), só de baixo para cima.
 */
export const VEIL_FRAGMENT = /* glsl */ `
uniform float uIsNarrow;
varying vec2 vUv;
${DITHER}
void main() {
  float side = vUv.x < 0.38 ? mix(0.82, 0.35, vUv.x / 0.38) : mix(0.35, 0.0, clamp((vUv.x - 0.38) / 0.22, 0.0, 1.0));
  float bottom = mix(0.7, 0.0, clamp(vUv.y / 0.22, 0.0, 1.0));
  float wide = 1.0 - (1.0 - side) * (1.0 - bottom) * 0.8;
  float narrow = vUv.y < 0.45 ? mix(0.92, 0.6, vUv.y / 0.45) : mix(0.6, 0.0, clamp((vUv.y - 0.45) / 0.25, 0.0, 1.0));
  float opacity = mix(wide, narrow, uIsNarrow);
  // O preto da página (#07080a), já multiplicado pela opacidade.
  vec3 color = vec3(0.027, 0.031, 0.039) * opacity;
  // A saída não pode ficar negativa (o buffer corta antes de misturar): o pontilhado só vai até a cor.
  float dither = getDither(gl_FragCoord.xy) * clamp(color.r * 255.0, 0.0, 1.0);
  gl_FragColor = vec4(color + dither, opacity);
}
`

/** Hash por célula, comum à simulação do sopro e às partículas de glifo. */
const CELL_HASH = /* glsl */ `
float cellHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
`

/**
 * Sopro dos glifos (prisma e leque), um texel por célula da grade (ping-pong): xy é o deslocamento da
 * partícula em relação à sua casa, em px do buffer, e zw a velocidade. O cursor em movimento empurra
 * as partículas no raio dele (no sentido do movimento e um pouco para fora), um redemoinho de ruído
 * espalha, e uma mola quase crítica traz cada uma de volta, cada uma no seu ritmo.
 * uPointer e uPointerVelocity: px do buffer, y para cima (velocidade em px por segundo).
 */
export const SCATTER_SIMULATION_FRAGMENT = /* glsl */ `
uniform sampler2D uState;
uniform vec2 uGrid;
uniform float uCell;
uniform vec2 uPointer;
uniform vec2 uPointerVelocity;
uniform float uRadius;
uniform float uStrength;
uniform float uReturnRate;
uniform float uDelta;
uniform float uTime;
varying vec2 vUv;
${NOISE}
${CELL_HASH}
void main() {
  vec2 cellIndex = floor(vUv * uGrid);
  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid);
  vec2 offset = state.xy;
  vec2 velocity = state.zw;
  float seed = cellHash(cellIndex);
  vec2 position = (cellIndex + 0.5) * uCell + offset;
  vec2 fromPointer = position - uPointer;
  float reach = length(fromPointer);
  float falloff = 1.0 - smoothstep(0.0, uRadius, reach);
  falloff *= falloff;
  float speed = length(uPointerVelocity);
  vec2 outward = reach > 0.001 ? fromPointer / reach : vec2(0.0);
  // Sopro: segue o cursor, abre um pouco para os lados; cada grão pega uma fração diferente.
  vec2 push = (uPointerVelocity * (0.55 + 0.9 * seed) + outward * speed * 0.45) * falloff * uStrength;
  velocity += push * uDelta;
  // Redemoinho: o grão em movimento faz curva pelo ruído, e o bloco vira areia solta.
  float turn = (noise(position * 0.012 + uTime * 0.4) - 0.5) * 6.28318;
  vec2 drift = vec2(cos(turn), sin(turn)) * length(velocity) * 0.9;
  velocity += drift * uDelta;
  // Volta: mola quase crítica, mais lenta ou mais rápida conforme o grão.
  float omega = uReturnRate * (0.7 + 0.6 * seed);
  velocity += (-omega * omega * offset - 1.7 * omega * velocity) * uDelta;
  offset += velocity * uDelta;
  // Nenhum grão vai longe demais da casa nem fica acumulando velocidade.
  float maxOffset = uRadius * 5.0;
  if (length(offset) > maxOffset) offset *= maxOffset / length(offset);
  gl_FragColor = vec4(offset, velocity);
}
`

/**
 * Prisma em ASCII como partículas: o cromo líquido é renderizado numa textura à parte (uPrism) e
 * cada célula da grade vira um glifo com casa própria. O glifo lê o brilho do metal no centro da
 * casa (ponto nas sombras, traço seguindo as bordas do reflexo, + e * nas altas luzes) e é desenhado
 * deslocado pelo sopro (uState): o caractere voa inteiro e volta. Casa sem metal: a partícula some.
 */
export const ASCII_PARTICLE_VERTEX = /* glsl */ `
uniform sampler2D uPrism;
uniform sampler2D uState;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vAlpha;
varying float vScatter;
${CELL_HASH}
float getLuminance(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 cellIndex = position.xy;
  vec2 home = (cellIndex + 0.5) * uCell;
  vec2 homeUv = home / uResolution;
  vec4 metal = texture2D(uPrism, homeUv);
  if (metal.a < 0.02 || homeUv.x > 1.0 || homeUv.y > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec2 texel = uCell / uResolution;
  // A textura do metal é linear: a raiz aproxima o brilho percebido.
  vBrightness = sqrt(clamp(getLuminance(metal.rgb), 0.0, 1.0));
  // Gradiente do brilho entre células vizinhas: o traço segue a borda do reflexo.
  float dx = getLuminance(texture2D(uPrism, homeUv + vec2(texel.x, 0.0)).rgb) - getLuminance(texture2D(uPrism, homeUv - vec2(texel.x, 0.0)).rgb);
  float dy = getLuminance(texture2D(uPrism, homeUv + vec2(0.0, texel.y)).rgb) - getLuminance(texture2D(uPrism, homeUv - vec2(0.0, texel.y)).rgb);
  vFlow = length(vec2(dx, dy)) > 0.001 ? normalize(vec2(-dy, dx)) : vec2(0.0, 1.0);
  vEnergy = smoothstep(0.04, 0.62, vBrightness);
  vAlpha = metal.a;
  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid) * uScatterAmount;
  // Quanto o glifo está fora de casa ou correndo: acende um pouco.
  vScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  vec2 screen = home + state.xy;
  gl_Position = vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uCell;
}
`

export const ASCII_PARTICLE_FRAGMENT = /* glsl */ `
uniform float uCell;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vAlpha;
varying float vScatter;
${GLSL_GLYPH}
void main() {
  vec2 cellPoint = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  // O glifo empurrado continua o mesmo caractere (o da sua casa): só voa e acende.
  float coverage = glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow, 1.2 / uCell);
  // Cromo frio nas sombras, puxando para o verde da marca nas altas luzes; mais claro quando solto.
  vec3 ink = mix(vec3(0.62, 0.66, 0.72), vec3(0.86, 0.97, 0.76), smoothstep(0.55, 1.0, vEnergy));
  ink = mix(ink, vec3(0.95, 0.96, 0.9), vScatter * 0.6);
  float level = (0.55 + 0.95 * vEnergy) * (1.0 + 0.45 * vScatter);
  float alpha = coverage * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(ink * level, alpha);
}
`

/**
 * Leque do espectro em ASCII colorido: a luz do leque é renderizada numa textura à parte
 * (uSpectrum) e cada célula da grade vira um glifo na cor da luz da sua casa. O brilho escolhe o
 * caractere (ponto na luz fraca, traço seguindo as faixas da película, + e * no mais forte); a mesma
 * simulação do prisma (uState) desloca o glifo, que voa inteiro e volta. Casa sem luz: some.
 */
export const SPECTRUM_PARTICLE_VERTEX = /* glsl */ `
uniform sampler2D uSpectrum;
uniform sampler2D uState;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform float uGain;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying vec3 vInk;
varying float vScatter;
${CELL_HASH}
float getLuminance(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 cellIndex = position.xy;
  vec2 home = (cellIndex + 0.5) * uCell;
  vec2 homeUv = home / uResolution;
  vec3 light = texture2D(uSpectrum, homeUv).rgb;
  float brightness = sqrt(clamp(getLuminance(light) * uGain, 0.0, 1.0));
  if (brightness < 0.12 || homeUv.x > 1.0 || homeUv.y > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec2 texel = uCell / uResolution;
  // Gradiente do brilho entre células vizinhas: o traço corre ao longo das faixas da película.
  float dx = getLuminance(texture2D(uSpectrum, homeUv + vec2(texel.x, 0.0)).rgb) - getLuminance(texture2D(uSpectrum, homeUv - vec2(texel.x, 0.0)).rgb);
  float dy = getLuminance(texture2D(uSpectrum, homeUv + vec2(0.0, texel.y)).rgb) - getLuminance(texture2D(uSpectrum, homeUv - vec2(0.0, texel.y)).rgb);
  vFlow = length(vec2(dx, dy)) > 0.0001 ? normalize(vec2(-dy, dx)) : vec2(1.0, 0.0);
  vBrightness = brightness;
  // Um pouco de sorteio por célula: a luz vira uma mistura de caracteres, não um bloco igual.
  float seed = cellHash(cellIndex);
  vEnergy = clamp(smoothstep(0.2, 0.85, brightness) + (seed - 0.5) * 0.35, 0.0, 1.0);
  // Tinta: o matiz da luz, saturado e no brilho cheio (a intensidade fica no nível do fragmento).
  vInk = light / max(max(light.r, max(light.g, light.b)), 0.0001);
  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid) * uScatterAmount;
  vScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  vec2 screen = home + state.xy;
  gl_Position = vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uCell;
}
`

export const SPECTRUM_PARTICLE_FRAGMENT = /* glsl */ `
uniform float uCell;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying vec3 vInk;
varying float vScatter;
${GLSL_GLYPH}
void main() {
  vec2 cellPoint = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float coverage = glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow, 1.2 / uCell);
  if (coverage < 0.01) discard;
  // Contido como o leque contínuo era: o espectro é fundo e não pode ofuscar o texto.
  float level = (0.35 + 0.65 * vBrightness) * (1.0 + 0.5 * vScatter);
  gl_FragColor = vec4(vInk * level * coverage, 1.0);
}
`

/** Feixe e leque: planos com UV (x ao longo da luz, y atravessando), em mistura aditiva. */
export const LIGHT_VERTEX = /* glsl */ `
attribute vec3 color;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vColor = color;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

/** Feixe branco: núcleo fino, halo gaussiano e fumaça acesa em volta, apagando nas pontas. */
export const BEAM_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vWorld;
${NOISE}
void main() {
  float across = abs(vUv.y - 0.5) * 2.0;
  float core = exp(-across * across * 900.0);
  float halo = exp(-across * across * 26.0);
  float smoke = fbm(vec2(vUv.x * 9.0 - uTime * 0.5, vUv.y * 3.0 + vWorld.z));
  float ends = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
  float light = (core * 1.6 + halo * (0.12 + 0.5 * smoke)) * ends * uIntensity;
  gl_FragColor = vec4(vec3(1.0, 0.99, 0.96) * light, 1.0);
}
`

/**
 * Leque do espectro como uma película iridescente (filme fino): uma folha contínua de luz em vez de
 * filetes. Não vai direto para a tela: é renderizado na textura que os glifos coloridos leem. A posição no leque vem do ângulo em volta da saída do prisma (sem costura entre as
 * fatias); a cor desliza com o ângulo de visão e com o tempo, em faixas largas e macias, e a luz
 * some devagar com a distância, na névoa. Brilho contido: o espectro é fundo, não pode ofuscar o texto.
 */
export const FAN_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform vec2 uExit;
uniform float uTopAngle;
uniform float uSpread;
uniform float uLength;
varying vec3 vWorld;
${NOISE}
// Paleta da marca (--prism) em cosseno: verde, ciano, azul, lilás, rosa, âmbar e de volta.
vec3 iridescence(float hue) {
  return 0.62 + 0.38 * cos(6.28318 * (hue + vec3(0.0, 0.3, 0.62)) + vec3(-1.2, -1.2, -1.2));
}
void main() {
  vec2 fromExit = vWorld.xy - uExit;
  float distanceFromExit = length(fromExit);
  float across = clamp((uTopAngle - atan(fromExit.y, fromExit.x)) / uSpread, 0.0, 1.0);
  float along = distanceFromExit / uLength;
  vec3 toCamera = normalize(cameraPosition - vWorld);
  float facing = abs(toCamera.z);
  float smoke = fbm(vec2(distanceFromExit * 0.35 - uTime * 0.3, across * 6.0 + vWorld.z * 0.5));
  // Filme fino: o matiz anda com a posição no leque, o ângulo de visão e o tempo.
  float hue = across * 0.9 + (1.0 - facing) * 0.35 + smoke * 0.12 - uTime * 0.02;
  vec3 color = iridescence(hue);
  // Faixas largas de brilho, como luz batendo numa película, e não linhas duras.
  float sheen = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(across * 26.0 + distanceFromExit * 0.25 - uTime * 0.5 + smoke * 3.0), 2.0);
  float edges = smoothstep(0.0, 0.12, across) * smoothstep(1.0, 0.88, across);
  float near = smoothstep(0.0, 0.6, distanceFromExit);
  float falloff = 1.0 / (1.0 + distanceFromExit * 0.06);
  float far = smoothstep(1.0, 0.55, along);
  float light = edges * near * falloff * far * sheen * (0.55 + 0.45 * smoke) * uIntensity;
  gl_FragColor = vec4(color * light, 1.0);
}
`
