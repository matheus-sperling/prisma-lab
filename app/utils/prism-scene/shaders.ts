// GLSL da cena da landing: o fundo de névoa, o prisma em ASCII, o feixe de luz e o leque do espectro.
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
 * Fundo de névoa escura: duas camadas de fumaça lenta (fbm) sobre o quase preto, acesas onde a luz
 * entra no prisma (uLight, em 0..1 da tela) e apagando nas bordas. Fica contido para o prisma em
 * ASCII ser o destaque e o texto ler bem. uTime fica parado com "reduzir movimento".
 */
export const FOG_BACKDROP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uLight;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = vUv * aspect;
  float near = fbm(p * 2.2 + vec2(uTime * 0.03, -uTime * 0.02));
  float far = fbm(p * 0.9 - vec2(uTime * 0.012, uTime * 0.008) + near * 0.6);
  float smoke = near * 0.45 + far * 0.55;
  float glow = exp(-2.6 * length((vUv - uLight) * aspect));
  float halo = exp(-9.0 * length((vUv - uLight) * aspect));
  vec2 centered = vUv - 0.5;
  float vignette = smoothstep(1.0, 0.25, length(centered * vec2(1.1, 1.0)));
  vec3 base = vec3(0.027, 0.031, 0.039);
  vec3 mist = vec3(0.11, 0.12, 0.13) * smoke * (0.35 + 0.65 * vignette);
  vec3 light = vec3(0.16, 0.17, 0.16) * glow * (0.5 + 0.8 * smoke) + vec3(0.06) * halo;
  gl_FragColor = vec4(base + mist + light, 1.0);
}
`

/**
 * Prisma em ASCII: o cromo líquido é renderizado numa textura à parte (uPrism) e aqui vira uma grade
 * de células. Cada célula lê o brilho do metal no seu centro e desenha um glifo: ponto nas sombras,
 * traço seguindo as bordas do reflexo nos tons médios, + e * nas altas luzes. Perto do cursor
 * (uPointer: xy em px do buffer, z = força) os glifos se agitam, embaralham e acendem.
 */
export const ASCII_PRISM_FRAGMENT = /* glsl */ `
uniform sampler2D uPrism;
uniform vec2 uResolution;
uniform float uCell;
uniform float uTime;
uniform vec3 uPointer;
uniform float uLensRadius;
varying vec2 vUv;
${GLSL_GLYPH}
float cellHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float getLuminance(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 fragment = vUv * uResolution;
  vec2 cellIndex = floor(fragment / uCell);
  vec2 center = (cellIndex + 0.5) * uCell;
  vec2 texel = uCell / uResolution;
  vec2 uv = center / uResolution;
  vec4 metal = texture2D(uPrism, uv);
  if (metal.a < 0.02) discard;
  // A textura do metal é linear: a raiz aproxima o brilho percebido.
  float brightness = sqrt(clamp(getLuminance(metal.rgb), 0.0, 1.0));
  // Gradiente do brilho entre células vizinhas: o traço segue a borda do reflexo.
  float dx = getLuminance(texture2D(uPrism, uv + vec2(texel.x, 0.0)).rgb) - getLuminance(texture2D(uPrism, uv - vec2(texel.x, 0.0)).rgb);
  float dy = getLuminance(texture2D(uPrism, uv + vec2(0.0, texel.y)).rgb) - getLuminance(texture2D(uPrism, uv - vec2(0.0, texel.y)).rgb);
  vec2 flow = length(vec2(dx, dy)) > 0.001 ? vec2(-dy, dx) : vec2(0.0, 1.0);
  float energy = smoothstep(0.04, 0.62, brightness);
  // Lente do cursor: sobe a energia, embaralha a direção e acende.
  float reach = length(center - uPointer.xy);
  float lens = uPointer.z * (1.0 - smoothstep(0.35 * uLensRadius, uLensRadius, reach));
  float scramble = cellHash(cellIndex + floor(uTime * 12.0));
  energy = mix(energy, max(energy, 0.45 + 0.55 * scramble), lens);
  float angle = scramble * 6.28318;
  flow = normalize(mix(normalize(flow), vec2(cos(angle), sin(angle)), lens * 0.85) + 1e-4);
  float coverage = glyphCoverage((fragment - center) / uCell, brightness, energy, flow, 1.2 / uCell);
  // Cromo frio nas sombras, puxando para o verde da marca nas altas luzes.
  vec3 ink = mix(vec3(0.62, 0.66, 0.72), vec3(0.86, 0.97, 0.76), smoothstep(0.55, 1.0, energy));
  float level = (0.55 + 0.95 * energy) * (1.0 + 0.6 * lens);
  float alpha = coverage * metal.a;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(ink * level, alpha);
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
 * filetes. A posição no leque vem do ângulo em volta da saída do prisma (sem costura entre as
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
