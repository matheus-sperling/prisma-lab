// GLSL da cena da landing: a fumaça do fundo, o feixe de luz e o leque do espectro. O feixe e o
// leque são luz atravessando a fumaça: o brilho é modulado pelo mesmo ruído que move a névoa.

/** Ruído de valor 2D e fbm de 3 oitavas, compartilhados pelos três shaders. */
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
export const SMOKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

/**
 * Fumaça preta: névoa escura que desliza devagar, um pouco mais clara onde a luz da cena passa
 * (uLight: ponto de luz na tela) e com grão de filme. uTime fica parado com "reduzir movimento".
 */
export const SMOKE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uLight;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  vec2 p = vUv * aspect * 2.2;
  float drift = uTime * 0.035;
  // Duas camadas que se deformam uma na outra: dobras de fumaça, não manchas redondas.
  vec2 warp = vec2(fbm(p + vec2(drift, -drift * 0.6)), fbm(p * 1.3 - vec2(drift * 0.8, drift)));
  float smoke = fbm(p * 1.1 + warp * 1.6 + vec2(drift * 0.5, 0.0));
  smoke = smoothstep(0.32, 0.86, smoke);
  float glow = exp(-2.4 * length((vUv - uLight) * aspect));
  vec3 base = vec3(0.027, 0.031, 0.039);
  vec3 lit = vec3(0.16, 0.17, 0.19);
  vec3 color = base + lit * smoke * (0.3 + 0.45 * glow);
  float grain = hash(vUv * uResolution + fract(uTime * 7.0) * 61.0) - 0.5;
  color += grain * 0.018;
  gl_FragColor = vec4(color, 1.0);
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
