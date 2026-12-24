// Relevo do fundo da landing: montanhas em ASCII no mesmo espaço 3D da cena, acesas pelo feixe (branco)
// e pelo leque (cores dos raios). São dois passes: TERRAIN_FIELD_FRAGMENT calcula relevo e luz com um
// pixel por célula da grade do prisma, e TERRAIN_GLYPH_FRAGMENT desenha um glifo por célula. Só os
// glifos somam luz; entre eles fica o preto da página, sem degradê que vire anéis em 8 bits.
import { GLSL_GLYPH } from '../candle-fabric/shader'
import { BEAM_ENTRY, BEAM_START, RAY_BASE_ANGLE, RAY_EXIT, RAY_SPREAD, TERRAIN } from './model'
import { BEAM_CORE, CELL_HASH, IRIDESCENCE, NOISE, PRISM_OUTLINE, glslFloat } from './shaders'

const glslVector = (values: readonly number[]) => `vec3(${values.map(glslFloat).join(', ')})`

/**
 * Um raio por célula até o relevo. Saída: rgb = cor já iluminada; a = 0 no céu ou, no relevo,
 * direção do traço (0 a 3, em oitavos de volta) x 64 + 1 + energia x 62, em 255 avos.
 */
export const TERRAIN_FIELD_FRAGMENT = /* glsl */ `
uniform float uCell;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uEye;
uniform mat4 uViewProjection;
uniform mat4 uClipToWorld;
// Sempre 1: com o limite dos laços vindo de fora, o driver não os desenrola e compila bem mais rápido.
uniform int uLoopUnit;
${NOISE}
${IRIDESCENCE}
const vec3 BEAM_FROM = ${glslVector(BEAM_START)};
const vec3 BEAM_TO = ${glslVector(BEAM_ENTRY)};
const vec3 FAN_EXIT = ${glslVector(RAY_EXIT)};
const float FAN_ANGLE = ${glslFloat(RAY_BASE_ANGLE)};
const float FAN_SPREAD = ${glslFloat(RAY_SPREAD)};
const float NEAR = 2.0;
const float STEP_GROWTH = 1.085;
const float DRIFT = 0.12;

// A cor do leque um pouco mais funda: espalhada em traços finos, a original lê como cinza.
vec3 getDeepInk(float hue) {
  vec3 ink = iridescence(hue);
  return ink * sqrt(ink);
}

// Quanto o relevo pode subir neste ponto (getTerrainCeiling sem o chão).
float getTerrainRise(vec2 ground) {
  return ${glslFloat(TERRAIN.hillHeight)} + ${glslFloat(TERRAIN.peakHeight)} * smoothstep(${glslFloat(TERRAIN.peakStart)}, ${glslFloat(TERRAIN.peakEnd)}, length(ground));
}

// Cristas: o ruído dobrado ao meio vira arestas vivas. Longe, as oitavas finas somem para não piscar.
float getHeight(vec2 ground, float reach) {
  vec2 p = ground * 0.13 + vec2(uTime * DRIFT * 0.13, 3.7);
  float ridge = 0.0;
  float amplitude = 0.62;
  for (int octave = 0; octave < 3 * uLoopUnit; octave++) {
    float fold = 1.0 - abs(2.0 * noise(p) - 1.0);
    ridge += amplitude * fold * fold;
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.1 + vec2(17.0, 9.0);
    amplitude *= octave == 0 ? 0.42 : 0.46 * (1.0 - smoothstep(30.0, 70.0, reach));
  }
  return ${glslFloat(TERRAIN.baseY)} + min(ridge, 1.0) * getTerrainRise(ground);
}

void main() {
  vec2 clip = floor(gl_FragCoord.xy) * uCell + 0.5 * uCell;
  clip = clip / uResolution * 2.0 - 1.0;
  vec4 far = uClipToWorld * vec4(clip, 1.0, 1.0);
  vec3 ray = normalize(far.xyz / far.w - uEye);
  // Passos cada vez maiores até passar para baixo do chão; depois a bisseção acerta o ponto.
  float reach = NEAR;
  float previous = NEAR;
  bool isHit = false;
  for (int i = 0; i < 48 * uLoopUnit; i++) {
    vec3 point = uEye + ray * reach;
    if (point.y < getHeight(point.xz, reach)) { isHit = true; break; }
    previous = reach;
    reach *= STEP_GROWTH;
  }
  if (!isHit) { gl_FragColor = vec4(0.0); return; }
  for (int i = 0; i < 5 * uLoopUnit; i++) {
    float middle = 0.5 * (previous + reach);
    vec3 point = uEye + ray * middle;
    if (point.y < getHeight(point.xz, middle)) reach = middle;
    else previous = middle;
  }
  vec3 hit = uEye + ray * reach;
  float gap = max(0.12, reach * 0.012);
  vec2 slope = vec2(
    getHeight(hit.xz + vec2(gap, 0.0), reach) - getHeight(hit.xz - vec2(gap, 0.0), reach),
    getHeight(hit.xz + vec2(0.0, gap), reach) - getHeight(hit.xz - vec2(0.0, gap), reach)
  ) / (2.0 * gap);
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  // Feixe: luz branca do ponto mais próximo dele.
  vec3 beamPath = BEAM_TO - BEAM_FROM;
  float beamAmount = clamp(dot(hit - BEAM_FROM, beamPath) / dot(beamPath, beamPath), 0.0, 1.0);
  vec3 toBeam = BEAM_FROM + beamPath * beamAmount - hit;
  float beamDistance = length(toBeam);
  float beamLight = pow(max(dot(normal, toBeam / beamDistance), 0.0), 3.0) / (1.0 + beamDistance * beamDistance * 0.03);

  // Leque: a cor do raio mais próximo, e mais luz onde ele encosta no chão.
  vec2 fromExit = hit.xy - FAN_EXIT.xy;
  float exitReach = length(fromExit);
  float angle = atan(fromExit.y, fromExit.x);
  float rayAngle = clamp(angle, FAN_ANGLE - 0.5 * FAN_SPREAD, FAN_ANGLE + 0.5 * FAN_SPREAD);
  float along = max(exitReach * cos(angle - rayAngle), 0.0);
  vec3 toFan = vec3(FAN_EXIT.xy + vec2(cos(rayAngle), sin(rayAngle)) * along, 0.0) - hit;
  float fanDistance = length(toFan) + 0.001;
  float fanLight = (0.2 + 0.8 * pow(max(dot(normal, toFan / fanDistance), 0.0), 2.0))
    / ((1.0 + fanDistance * fanDistance * 0.018) * (1.0 + along * 0.03));
  float across = (FAN_ANGLE + 0.5 * FAN_SPREAD - rayAngle) / FAN_SPREAD;
  vec3 fanInk = getDeepInk(across * 0.9 - uTime * 0.02);

  // Ao longe, o prisma inteiro é a lâmpada: branca do lado do feixe, colorida do lado do leque.
  vec3 toPrism = normalize(vec3(0.0, 9.0, 0.0) - hit);
  float glow = pow(max(dot(normal, toPrism), 0.0), 2.0) * exp(-reach * 0.011);
  vec3 white = vec3(0.72, 0.78, 0.86);
  vec3 sideInk = 1.15 * getDeepInk(0.12 + 0.55 * atan(hit.x, -hit.z) / 1.5708 - uTime * 0.01);
  vec3 glowInk = mix(white, sideInk, 0.85 * smoothstep(-6.0, 14.0, hit.x));

  // Cristas acesas e vales quase vazios: é o contraste que faz o relevo ler como montanha.
  float relative = (hit.y - (${glslFloat(TERRAIN.baseY)})) / (getTerrainRise(hit.xz));
  float crest = 0.12 + 0.88 * smoothstep(0.22, 0.8, relative);
  vec3 color = white * 0.05 + (white * beamLight * 0.75 + fanInk * fanLight * 1.5 + glowInk * glow * 0.95) * crest;
  // Longe demais, o relevo se apaga antes de acabar.
  color *= 1.0 - smoothstep(70.0, 96.0, reach);
  float energy = clamp(1.6 * max(color.r, max(color.g, color.b)), 0.0, 1.0);

  // O traço desce a encosta, visto da câmera.
  vec3 downhill = normalize(vec3(-slope.x, -dot(slope, slope), -slope.y) + vec3(0.0001, 0.0, 0.0));
  vec4 from = uViewProjection * vec4(hit, 1.0);
  vec4 to = uViewProjection * vec4(hit + downhill * gap, 1.0);
  vec2 flow = (to.xy / to.w - from.xy / from.w) * uResolution;
  float direction = mod(floor(atan(flow.y, flow.x) / 0.7854 + 0.5) + 8.0, 4.0);
  gl_FragColor = vec4(min(color, 1.0), (direction * 64.0 + 1.0 + floor(energy * 62.0)) / 255.0);
}
`

/**
 * Um glifo por célula do relevo. A célula inteira se apaga onde há metal, leque, feixe, rótulo ou
 * gráfico: o fundo não se mistura com o que está na frente. Quando o cursor sopra os símbolos do
 * prisma ou da luz para fora de casa, o relevo reaparece ali, em vez de um buraco preto com a forma
 * deles, e some de novo quando eles voltam. Mistura aditiva.
 */
export const TERRAIN_GLYPH_FRAGMENT = /* glsl */ `
uniform sampler2D uTerrain;
uniform vec2 uGrid;
uniform float uCell;
uniform vec2 uResolution;
uniform float uPresence;
uniform sampler2D uPrism;
uniform sampler2D uSpectrum;
uniform sampler2D uLabelMask;
// Deslocamento de cada glifo em px do buffer: sopro do cursor (todos) e explosão do sinal (só o prisma).
uniform sampler2D uState;
uniform sampler2D uBurstState;
uniform float uScatterAmount;
uniform vec4 uRuleRect;
uniform vec4 uRulePulse;
uniform vec4 uTestRect;
uniform vec4 uTestMetrics;
// Começo e fim do feixe na tela, em px do buffer.
uniform vec2 uFrom;
uniform vec2 uTo;
// Distância 3D ao longo do feixe (ver BEAM_CORE).
uniform vec4 uWorldSpan;
// Luz do feixe: apagado ou fora do quadro, ele não abre espaço.
uniform float uBeamLight;
// Relógio dos candles do feixe.
uniform float uTime;
// Quanto a bordinha do prisma está acesa (ver PRISM_OUTLINE).
uniform float uOutline;
${GLSL_GLYPH}
${CELL_HASH}
${BEAM_CORE}
${PRISM_OUTLINE}
// Abaixo de 0.78, glyphCoverage só desenha pontos e traços: + e * ficam para o prisma.
const float MAX_ENERGY = 0.74;
// 0 dentro da janela do gráfico, 1 a partir de margin células dela.
float getWindowClear(vec2 point, vec4 rect, float strength, float margin) {
  if (strength < 0.001 || rect.z <= 1.0 || rect.w <= 1.0) return 1.0;
  vec2 outside = max(rect.xy - point, point - rect.xy - rect.zw) / uCell;
  return 1.0 - (1.0 - smoothstep(0.0, margin, max(outside.x, outside.y))) * smoothstep(0.0, 0.4, strength);
}
// Metal com brilho abaixo disto quase não desenha ponto; a malha do interior do prisma fica acima.
const float DARK_METAL = 0.19;
// Quanto o prisma deixa o relevo aparecer: nada no metal, tudo fora dele. Na beirada (até duas casas
// da silhueta) o cromo quase preto só esconde onde a bordinha tem um traço; no resto sobraria uma
// linha escura no contorno.
float getPrismClear(vec2 cellIndex, vec2 homeUv) {
  vec4 metal = texture2D(uPrism, homeUv);
  if (metal.a < 0.02) return 1.0;
  float brightness = sqrt(clamp(dot(metal.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0));
  if (brightness >= DARK_METAL) return 0.0;
  vec2 reach = 2.0 * uCell / uResolution;
  float outline = min(
    min(texture2D(uPrism, homeUv + vec2(reach.x, 0.0)).a, texture2D(uPrism, homeUv - vec2(reach.x, 0.0)).a),
    min(texture2D(uPrism, homeUv + vec2(0.0, reach.y)).a, texture2D(uPrism, homeUv - vec2(0.0, reach.y)).a));
  if (outline > 0.02) return 0.0;
  float stroke = step(0.01, getOutlineGlint(cellIndex)) * getOutlineWeight(homeUv);
  return (1.0 - smoothstep(0.1, DARK_METAL, brightness)) * (1.0 - stroke);
}
// Quanto o glifo desta casa saiu dela, na mesma curva de getLandingClear.
float getAwayAmount(vec2 offset, float released) {
  return smoothstep(0.25, 1.0, length(offset) * released / uCell);
}
void main() {
  vec2 cellIndex = floor(gl_FragCoord.xy / uCell);
  vec4 terrain = texture2D(uTerrain, (cellIndex + 0.5) / uGrid);
  float code = floor(terrain.a * 255.0 + 0.5) - 1.0;
  if (code < 0.0) discard;
  vec2 home = (cellIndex + 0.5) * uCell;
  vec2 homeUv = min(home / uResolution, vec2(1.0));
  float clear = 1.0 - clamp(texture2D(uLabelMask, homeUv).r, 0.0, 1.0);
  clear *= getWindowClear(home, uRuleRect, uRulePulse.w, 3.0) * getWindowClear(home, uTestRect, uTestMetrics.z, 3.0);
  // Em volta dos gráficos os glifos ficam presos mesmo com o sopro (chartHold): ali ninguém saiu de casa.
  float released = getWindowClear(home, uRuleRect, uRulePulse.w, 8.0) * getWindowClear(home, uTestRect, uTestMetrics.z, 8.0);
  vec2 stateUv = (cellIndex + 0.5) / uGrid;
  vec2 blown = texture2D(uState, stateUv).xy * uScatterAmount;
  vec2 burst = texture2D(uBurstState, stateUv).xy * uScatterAmount;
  float prismAway = getAwayAmount(blown + burst, released);
  float lightAway = getAwayAmount(blown, released);
  float prismClear = getPrismClear(cellIndex, homeUv);
  clear *= mix(prismClear, 1.0, prismAway);
  vec3 spectrum = texture2D(uSpectrum, homeUv).rgb;
  float spectrumClear = 1.0 - smoothstep(0.004, 0.03, max(spectrum.r, max(spectrum.g, spectrum.b)));
  vec2 path = uTo - uFrom;
  // Feixe: a casa cede ao símbolo dele que acende ali (a conta de beamLight em BEAM_CELL_VERTEX), na
  // medida em que ele aparece.
  float pathLength = max(length(path), 1.0);
  vec2 along = path / pathLength;
  vec2 fromStart = home - uFrom;
  float progress = dot(fromStart, along) / pathLength;
  float worldDistance = getBeamWorldDistance(uWorldSpan, progress);
  float core = getBeamCore(fromStart, along, worldDistance);
  float isLit = getBeamLit(cellIndex, core);
  float beamLight = core * isLit * getBeamFadeIn(progress, worldDistance) * step(progress, 1.0) * uBeamLight;
  float pulse = getPulseShape(fract(getPulsePhase(worldDistance)));
  float beamClear = 1.0 - getBeamCover(core, pulse) * smoothstep(0.04, 0.3, beamLight);
  clear *= mix(spectrumClear * beamClear, 1.0, lightAway);
  // Atrás do texto, que em paisagem fica à esquerda, o relevo se acalma.
  if (uResolution.x > uResolution.y) clear *= mix(0.5, 1.0, smoothstep(0.24, 0.42, homeUv.x));
  if (clear < 0.01) discard;
  float direction = floor(code / 64.0);
  float energy = (code - direction * 64.0) / 62.0;
  vec2 flow = vec2(cos(direction * 0.7854), sin(direction * 0.7854));
  float coverage = glyphCoverage(gl_FragCoord.xy / uCell - cellIndex - 0.5, energy, energy * MAX_ENERGY, flow, 1.2 / uCell);
  vec3 ink = terrain.rgb;
  gl_FragColor = vec4(ink * coverage * clear * uPresence, 1.0);
}
`
