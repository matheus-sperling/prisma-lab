// GLSL da cena da landing: o fundo de candles em ASCII, o feixe de luz e o leque do espectro. O feixe
// e o leque são luz atravessando uma névoa: o brilho é modulado por ruído.
import { GLSL_CANDLE_CHART, GLSL_FABRIC, GLSL_GLYPH } from '../candle-fabric/shader'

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

/** Lado de cada célula do fundo ASCII e escala dos gráficos nele (maior que no tecido, para ler em células). */
export const ASCII_CELL_PX = 10
const ASCII_CHART_SCALE = 0.6

/**
 * Fundo de candles em ASCII: a tela vira uma grade de células, cada uma com um glifo do mesmo
 * gráfico de candles do tecido do login, rolando em faixas inclinadas. Corpo de candle vira traço
 * (verde ou vermelho), a média móvel vira ponto âmbar e o vazio, ponto cinza miúdo. Tudo apagado,
 * para não disputar com o texto e o prisma; clareia perto de onde a luz entra no prisma (uLight).
 * uTime fica parado com "reduzir movimento".
 */
export const ASCII_CANDLES_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec2 uResolution;
uniform float uPixelRatio;
uniform vec2 uLight;
varying vec2 vUv;
${GLSL_FABRIC}
${GLSL_CANDLE_CHART}
${GLSL_GLYPH}
void main() {
  vec2 fragment = vUv * uResolution;
  float cell = ${ASCII_CELL_PX.toFixed(1)} * uPixelRatio;
  vec2 center = (floor(fragment / cell) + 0.5) * cell;
  // Espaço do tecido: centrado, y para cima, uma unidade = altura da tela.
  vec2 p = (center - 0.5 * uResolution) / uResolution.y;
  vec2 g = vec2(dot(p, AXIS), dot(p, NORMAL)) * ${ASCII_CHART_SCALE.toFixed(1)};
  vec4 chart = sampleChart(g, uTime * 0.8, uResolution.y / uPixelRatio);
  float isBody = step(0.75, chart.a);
  // Corpo: o "|" do candle; resto: ponto do tamanho da cobertura.
  float coverage = glyphCoverage((fragment - center) / cell, chart.a, 0.6 * isBody, vec2(0.0, 1.0), 1.2 / cell);
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  float glow = exp(-2.2 * length((vUv - uLight) * aspect));
  vec3 ink = mix(vec3(0.2, 0.22, 0.25), chart.rgb, step(0.05, chart.a));
  float brightness = (0.16 + 0.34 * isBody) * (0.55 + 0.9 * glow);
  vec2 centered = vUv - 0.5;
  float vignette = smoothstep(0.95, 0.2, length(centered * vec2(1.1, 1.0)));
  vec3 base = vec3(0.027, 0.031, 0.039);
  gl_FragColor = vec4(base + ink * coverage * brightness * (0.45 + 0.55 * vignette), 1.0);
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

/** Leque do espectro: cor de cada raio (vColor) na fumaça, forte na saída e sumindo com a distância. */
export const FAN_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vWorld;
${NOISE}
void main() {
  float distance = vUv.x;
  float smoke = fbm(vec2(distance * 7.0 - uTime * 0.35, vUv.y * 5.0 + vWorld.z * 0.5));
  float falloff = pow(1.0 - distance, 1.6) * smoothstep(0.0, 0.04, distance);
  float edges = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  float light = falloff * edges * (0.25 + 0.75 * smoke) * uIntensity;
  gl_FragColor = vec4(vColor * light, 1.0);
}
`
