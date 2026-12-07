// GLSL da cena da landing: o véu do texto, o prisma e o leque do espectro em ASCII (glifos que o
// cursor sopra) e o feixe de luz, sobre fundo preto sólido (#07080a).
// O feixe e o leque são luz atravessando uma névoa: o brilho é modulado por ruído.
import { GLSL_GLYPH } from '../candle-fabric/shader'
import { BEAM_LENGTH, BEAM_PULSE_BLOCK, BEAM_PULSE_SPEED } from './model'

const glslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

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

/** Plano em tela cheia (véu e simulação do sopro). */
export const BACKDROP_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

/**
 * Véu que escurece o lado do texto, desenhado por último sobre a cena (mistura normal em alfa direto).
 * Usa o preto exato da página (#07080a = 7, 8, 10 / 255): sobre o fundo preto sólido resulta no mesmo
 * tom sem criar faixas, e escurece só o feixe, o espectro e as moedas que passam atrás do texto.
 * Mesmos degradês do CSS (.landing-veil): da esquerda e de baixo mais um escurecimento geral; no
 * celular (uIsNarrow), só de baixo para cima. uAmount apaga o véu na abertura, com o prisma no centro.
 */
export const VEIL_FRAGMENT = /* glsl */ `
uniform float uIsNarrow;
uniform float uAmount;
varying vec2 vUv;
void main() {
  float side = vUv.x < 0.38 ? mix(0.82, 0.35, vUv.x / 0.38) : mix(0.35, 0.0, clamp((vUv.x - 0.38) / 0.22, 0.0, 1.0));
  float bottom = mix(0.7, 0.0, clamp(vUv.y / 0.22, 0.0, 1.0));
  float wide = 1.0 - (1.0 - side) * (1.0 - bottom) * 0.8;
  float narrow = vUv.y < 0.45 ? mix(0.92, 0.6, vUv.y / 0.45) : mix(0.6, 0.0, clamp((vUv.y - 0.45) / 0.25, 0.0, 1.0));
  float opacity = mix(wide, narrow, uIsNarrow) * uAmount;
  // O preto exato da página (#07080a): sobre o fundo liso não cria degraus, só escurece feixe e espectro.
  gl_FragColor = vec4(vec3(7.0, 8.0, 10.0) / 255.0, opacity);
}
`

/** Hash por célula, comum à simulação do sopro e às partículas de glifo. */
const CELL_HASH = /* glsl */ `
float cellHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
`

/** Paleta da marca (--prism) em cosseno, comum ao leque e ao impacto de saída. */
const IRIDESCENCE = /* glsl */ `
// Paleta da marca (--prism) em cosseno: verde, ciano, azul, lilás, rosa, âmbar e de volta.
vec3 iridescence(float hue) {
  return 0.62 + 0.38 * cos(6.28318 * (hue + vec3(0.0, 0.3, 0.62)) + vec3(-1.2, -1.2, -1.2));
}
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
 * Leque do espectro em ASCII colorido e impacto 3D na face de saída: a luz do leque é renderizada
 * numa textura à parte (uSpectrum) e cada célula da grade vira um glifo na cor da luz da sua casa.
 * Quando a face direita de saída abre para a câmera (uExitImpactAmount), um ponto quente fixo que
 * só pisca e dispara ondas iridescentes quando um candle verde ou vermelho entra no prisma é
 * projetado em perspectiva 3D no plano da face (uExitClipToFace) e recortado aos limites dela e
 * à máscara do prisma (uPrism). Cada célula desenha só o glifo vencedor, sem empilhar caracteres;
 * a mesma simulação do prisma (uState) desloca o glifo, que voa inteiro e volta.
 */
export const SPECTRUM_PARTICLE_VERTEX = /* glsl */ `
uniform sampler2D uSpectrum;
uniform sampler2D uPrism;
uniform sampler2D uState;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform float uGain;
uniform float uTime;
uniform float uIntensity;
uniform float uExitImpactAmount;
uniform mat3 uExitClipToFace;
uniform vec2 uExitHalfExtent;
uniform float uExitFaceVOffset;
uniform float uExitImpactWorldRadius;
uniform vec2 uExitDirection;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying vec3 vInk;
varying float vScatter;
varying float vLevel;
${CELL_HASH}
${IRIDESCENCE}
const float BEAM_LENGTH_WORLD = ${glslFloat(BEAM_LENGTH)};
const float BEAM_PULSE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float BEAM_PULSE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
float getLuminance(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 cellIndex = position.xy;
  vec2 home = (cellIndex + 0.5) * uCell;
  vec2 homeUv = home / uResolution;
  if (homeUv.x > 1.0 || homeUv.y > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  vec3 light = texture2D(uSpectrum, homeUv).rgb;
  // A raiz do leque é mais fina que uma célula: a casa lê cinco pontos e fica com o mais forte,
  // para o espectro nascer colado ao impacto de saída, sem vão escuro entre os dois.
  vec2 quarterCell = uCell * 0.35 / uResolution;
  float rootLuminance = max(
    max(getLuminance(texture2D(uSpectrum, homeUv + vec2(quarterCell.x, quarterCell.y)).rgb), getLuminance(texture2D(uSpectrum, homeUv + vec2(-quarterCell.x, quarterCell.y)).rgb)),
    max(getLuminance(texture2D(uSpectrum, homeUv + vec2(quarterCell.x, -quarterCell.y)).rgb), getLuminance(texture2D(uSpectrum, homeUv - quarterCell).rgb)));
  float spectrumBrightness = sqrt(clamp(max(getLuminance(light), rootLuminance) * uGain, 0.0, 1.0));
  float spectrumLight = spectrumBrightness * step(0.12, spectrumBrightness);
  // Impacto de saída: só acende quando a face direita está visível na câmera, projetado em 3D no
  // plano real da face (uExitClipToFace) e recortado aos limites dela e à máscara do vidro.
  float exitImpact = 0.0;
  float exitGlow = 0.0;
  float exitWave = 0.0;
  vec2 impactGradient = vec2(1.0, 0.0);
  vec3 exitInk = vec3(1.0, 0.99, 0.96);
  if (uExitImpactAmount > 0.001) {
    float hasPrism = 1.0 - step(texture2D(uPrism, homeUv).a, 0.02);
    if (hasPrism > 0.5) {
      vec2 clipCoordinate = home / uResolution * 2.0 - 1.0;
      vec3 projectedFace = uExitClipToFace * vec3(clipCoordinate, 1.0);
      if (projectedFace.z > 0.0001) {
        vec2 faceOffset = projectedFace.xy / projectedFace.z;
        vec2 faceCenterOffset = vec2(faceOffset.x, faceOffset.y + uExitFaceVOffset);
        float faceMask = (1.0 - smoothstep(uExitHalfExtent.x - 0.08, uExitHalfExtent.x, abs(faceCenterOffset.x)))
          * (1.0 - smoothstep(uExitHalfExtent.y - 0.08, uExitHalfExtent.y, abs(faceCenterOffset.y)));
        float faceDistance = length(faceOffset);
        float radius = faceDistance / max(uExitImpactWorldRadius, 0.001);
        vec2 faceDirection = faceDistance > 0.0001 ? faceOffset / faceDistance : vec2(1.0, 0.0);
        vec2 deltaFaceX = (uExitClipToFace[0].xy - faceOffset * uExitClipToFace[0].z) / projectedFace.z;
        vec2 deltaFaceY = (uExitClipToFace[1].xy - faceOffset * uExitClipToFace[1].z) / projectedFace.z;
        vec2 radiusGradient = vec2(dot(faceDirection, deltaFaceX), dot(faceDirection, deltaFaceY)) * (2.0 / uResolution) / max(uExitImpactWorldRadius, 0.001);
        float radiusGradientLength = length(radiusGradient);
        impactGradient = radiusGradientLength > 0.00001 ? radiusGradient / radiusGradientLength : vec2(1.0, 0.0);
        // Sincronizado direto com a chegada de cada candle real (verde ou vermelho) na entrada do prisma.
        float exitPhase = (BEAM_LENGTH_WORLD - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
        float blockPhase = fract(exitPhase);
        float arrivedIndex = floor(exitPhase) + step(0.32, blockPhase);
        float arrivedSeed = cellHash(vec2(arrivedIndex, 17.0));
        float isPulse = step(0.78, arrivedSeed);
        float age = fract(0.32 - blockPhase);
        float fade = (1.0 - age) * (1.0 - age);
        // Ponto quente estável: só pisca e dispara onda quando um candle verde ou vermelho entra.
        float glow = exp(-radius * radius * 5.0) * (1.0 + 0.85 * isPulse * fade * fade);
        exitGlow = glow * step(0.12, glow);
        // Onda: anel iridescente no plano da face com espessura de ~1 célula na tela.
        float waveOffset = abs(radius - (0.15 + age * 1.6)) / max(radiusGradientLength * uCell, 0.0001);
        exitWave = (1.0 - smoothstep(0.3, 0.7, waveOffset)) * fade * isPulse * 1.3;
        // Cores da película alinhadas de cima para baixo ao leque (verde em cima, âmbar embaixo), sem salto fora dos candles.
        float faceAcross = clamp(0.5 - faceOffset.y / (max(uExitImpactWorldRadius, 0.001) * 3.0), 0.0, 1.0);
        float exitHue = faceAcross * 0.85 + isPulse * fade * arrivedSeed * 0.18 - uTime * 0.04;
        vec3 spectrumTone = pow(max(iridescence(exitHue), vec3(0.001)), vec3(1.4));
        vec3 vividTone = spectrumTone / max(max(spectrumTone.r, max(spectrumTone.g, spectrumTone.b)), 0.0001);
        float waveDominance = step(exitGlow, exitWave);
        float colorMix = clamp(max(smoothstep(0.2, 0.85, radius) * 0.85, max(isPulse * fade * 0.75, waveDominance * 0.92)), 0.0, 1.0);
        exitInk = mix(vec3(1.0, 0.99, 0.96), mix(vec3(1.0), vividTone, 0.9), colorMix);
        exitImpact = max(exitGlow * 1.65, exitWave * 1.45) * faceMask * hasPrism * uExitImpactAmount * uIntensity;
      }
    }
  }
  if (max(spectrumLight, exitImpact) < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float seed = cellHash(cellIndex);
  float spectrumLevel = spectrumLight > 0.0 ? 0.35 + 0.65 * spectrumLight : 0.0;
  float exitBrightness = clamp(max(exitGlow, exitWave), 0.0, 1.0);
  float exitLevel = (0.55 + 0.75 * exitBrightness) * exitImpact;
  if (exitLevel > spectrumLevel) {
    // Núcleo: + e * estável até um candle entrar; halo: pontos; onda: traço tangente à elipse na tela.
    bool isWave = exitWave > exitGlow;
    vInk = exitInk;
    vBrightness = exitBrightness;
    vEnergy = isWave ? 0.6 : clamp(smoothstep(0.15, 0.85, exitGlow) + (fract(seed * 7.13) - 0.5) * 0.15, 0.0, 1.0);
    vFlow = isWave ? vec2(-impactGradient.y, impactGradient.x) : uExitDirection;
    vLevel = exitLevel;
  }
  else {
    vec2 texel = uCell / uResolution;
    // Gradiente do brilho entre células vizinhas: o traço corre ao longo das faixas da película.
    float dx = getLuminance(texture2D(uSpectrum, homeUv + vec2(texel.x, 0.0)).rgb) - getLuminance(texture2D(uSpectrum, homeUv - vec2(texel.x, 0.0)).rgb);
    float dy = getLuminance(texture2D(uSpectrum, homeUv + vec2(0.0, texel.y)).rgb) - getLuminance(texture2D(uSpectrum, homeUv - vec2(0.0, texel.y)).rgb);
    vFlow = length(vec2(dx, dy)) > 0.0001 ? normalize(vec2(-dy, dx)) : vec2(1.0, 0.0);
    vBrightness = spectrumBrightness;
    // Um pouco de sorteio por célula: a luz vira uma mistura de caracteres, não um bloco igual.
    vEnergy = clamp(smoothstep(0.2, 0.85, spectrumBrightness) + (seed - 0.5) * 0.35, 0.0, 1.0);
    // Tinta: o matiz da vizinhança (várias células em volta, num ponto sorteado por casa), e não só o
    // da casa, para uma cor passar à outra num degradê pontilhado, sem divisa marcada entre as faixas.
    float turn = seed * 6.28318;
    vec2 jitter = vec2(cos(turn), sin(turn)) * texel * (1.0 + 2.5 * fract(seed * 13.7));
    vec3 blurred = light * 0.6 + texture2D(uSpectrum, homeUv + jitter).rgb;
    for (int index = 0; index < 8; index++) {
      float angle = float(index) * 0.785398 + seed * 0.785398;
      blurred += texture2D(uSpectrum, homeUv + vec2(cos(angle), sin(angle)) * texel * 3.5).rgb * 0.5;
    }
    vec3 hue = blurred / max(max(blurred.r, max(blurred.g, blurred.b)), 0.0001);
    // Saturação um pouco contida: com o branco no meio, as cores vizinhas se fundem mais fácil ao olho.
    vInk = mix(vec3(1.0), hue, 0.82);
    vLevel = spectrumLevel;
  }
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
varying float vLevel;
${GLSL_GLYPH}
void main() {
  vec2 cellPoint = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float coverage = glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow, 1.2 / uCell);
  if (coverage < 0.01) discard;
  float level = vLevel * (1.0 + 0.5 * vScatter);
  gl_FragColor = vec4(vInk * level * coverage, 1.0);
}
`

/**
 * Feixe de luz em ASCII, na mesma grade e no mesmo tamanho dos glifos do prisma e do leque: uma faixa
 * de uma a duas células do começo (uFrom) à face do prisma (uTo), em px do buffer (y para cima).
 * Os dados de mercado correm por ela em coordenadas 3D do mundo ancoradas no contato (uWorldSpan),
 * então nem a rolagem nem o giro do cursor aceleram ou deslocam os pulsos verdes e vermelhos dos candles. Casa com metal (uPrism) fica de fora:
 * com a face de entrada de costas, a luz para na silhueta e sem impacto. Quando a face de entrada vira
 * para a câmera (uBeamOverFace), o feixe segue até o contato real na face (uReach) e, quando ela está
 * realmente aberta (uImpactAmount), o impacto (ponto quente e ondas na cor do pulso) é projetado em
 * perspectiva 3D no plano da própria face (uClipToFace) e recortado aos limites dela.
 * O sopro do cursor (uState) vale aqui também.
 */
export const BEAM_CELL_VERTEX = /* glsl */ `
uniform sampler2D uPrism;
uniform sampler2D uState;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform vec2 uReach;
uniform vec4 uWorldSpan;
uniform float uBeamOverFace;
uniform float uImpactAmount;
uniform mat3 uClipToFace;
uniform vec2 uEntryHalfExtent;
uniform float uImpactWorldRadius;
uniform vec2 uInnerFrom;
uniform vec2 uInnerTo;
uniform float uInnerAmount;
uniform float uInnerTailAmount;
uniform vec2 uInnerTailDirection;
uniform float uTime;
uniform float uIntensity;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vLight;
varying float vScatter;
varying vec3 vInk;
${CELL_HASH}
const float BEAM_LENGTH_WORLD = ${glslFloat(BEAM_LENGTH)};
const float BEAM_PULSE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float BEAM_PULSE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
// Só existem candles verdes e vermelhos (nunca candle branco), saturados para a cor não lavar na mistura aditiva.
vec3 getPulseInk(float pulseSeed) {
  return pulseSeed > 0.89 ? vec3(1.0, 0.16, 0.24) : vec3(0.22, 1.0, 0.36);
}
void main() {
  vec2 cellIndex = position.xy;
  vec2 home = (cellIndex + 0.5) * uCell;
  vec2 path = uTo - uFrom;
  float pathLength = max(length(path), 1.0);
  vec2 along = path / pathLength;
  vec2 fromStart = home - uFrom;
  float progress = dot(fromStart, along) / pathLength;
  float aside = abs(dot(fromStart, vec2(-along.y, along.x)));
  float clampedProgress = clamp(progress, 0.0, 1.0);
  // Distância 3D exata ao longo do feixe (interpolação perspectiva em 1/depth): constante na rolagem e no giro do cursor.
  float worldDistance = mix(uWorldSpan.x, uWorldSpan.y, clampedProgress) / max(mix(uWorldSpan.z, uWorldSpan.w, clampedProgress), 0.000001);
  // Espinha: uma casa por coluna (ou linha, se o feixe for mais de pé), a mais próxima do eixo, como
  // uma reta de Bresenham. Ela é contínua desde o começo; o halo em volta engrossa perto do prisma.
  bool isFlat = abs(along.x) >= abs(along.y);
  vec2 major = isFlat ? along : along.yx;
  vec2 homeMajor = isFlat ? fromStart : fromStart.yx;
  float slope = abs(major.y / major.x);
  float lineOffset = (homeMajor.y - homeMajor.x * major.y / major.x) / uCell;
  float spine = step(abs(lineOffset), 0.5);
  // Degrau: a reta sai desta casa para a vizinha de cima ou de baixo; nas demais ela segue reta.
  bool isStair = abs(lineOffset) + slope * 0.5 > 0.5;
  float width = uCell * mix(0.35, 1.3, clamp(worldDistance / BEAM_LENGTH_WORLD, 0.0, 1.0));
  float core = max(spine, exp(-aside * aside / (width * width)));
  float seed = cellHash(cellIndex);
  // Faixa cheia no eixo; nas bordas, cada casa acende ou não pelo sorteio: a luz se desfaz em grãos.
  float isLit = step(seed, core * 1.25);
  float reachProgress = dot(uReach - uFrom, along) / pathLength;
  float isOverFace = uBeamOverFace * step(progress, reachProgress);
  float hasPrism = 1.0 - step(texture2D(uPrism, home / uResolution).a, 0.02);
  float isOutside = max(1.0 - hasPrism, isOverFace);
  float ends = step(0.0, progress) * smoothstep(0.0, BEAM_LENGTH_WORLD * 0.2, worldDistance) * mix(step(progress, 1.0), step(progress, reachProgress), uBeamOverFace);
  float beamLight = core * isLit * isOutside * ends * uIntensity;
  // Impacto: só acende quando a face de entrada está visível na câmera, projetado em perspectiva 3D
  // no plano real da face (uClipToFace) e recortado aos limites dela e à máscara do vidro.
  float impact = 0.0;
  float impactGlow = 0.0;
  float impactWave = 0.0;
  vec2 impactGradient = vec2(1.0, 0.0);
  vec3 impactInk = vec3(1.0, 0.99, 0.96);
  if (uImpactAmount > 0.001) {
    vec2 clipCoordinate = home / uResolution * 2.0 - 1.0;
    vec3 projectedFace = uClipToFace * vec3(clipCoordinate, 1.0);
    if (projectedFace.z > 0.0001) {
      vec2 faceOffset = projectedFace.xy / projectedFace.z;
      float faceMask = (1.0 - smoothstep(uEntryHalfExtent.x - 0.08, uEntryHalfExtent.x, abs(faceOffset.x)))
        * (1.0 - smoothstep(uEntryHalfExtent.y - 0.08, uEntryHalfExtent.y, abs(faceOffset.y)));
      float faceDistance = length(faceOffset);
      float radius = faceDistance / max(uImpactWorldRadius, 0.001);
      vec2 faceDirection = faceDistance > 0.0001 ? faceOffset / faceDistance : vec2(1.0, 0.0);
      vec2 deltaFaceX = (uClipToFace[0].xy - faceOffset * uClipToFace[0].z) / projectedFace.z;
      vec2 deltaFaceY = (uClipToFace[1].xy - faceOffset * uClipToFace[1].z) / projectedFace.z;
      vec2 radiusGradient = vec2(dot(faceDirection, deltaFaceX), dot(faceDirection, deltaFaceY)) * (2.0 / uResolution) / max(uImpactWorldRadius, 0.001);
      float radiusGradientLength = length(radiusGradient);
      impactGradient = radiusGradientLength > 0.00001 ? radiusGradient / radiusGradientLength : vec2(1.0, 0.0);
      // Pulso que chegou por último no centro da face (coordenada fixa em BEAM_LENGTH_WORLD: imune à rolagem e ao cursor).
      float entryPhase = (BEAM_LENGTH_WORLD - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
      float blockPhase = fract(entryPhase);
      float arrivedIndex = floor(entryPhase) + step(0.32, blockPhase);
      float arrivedSeed = cellHash(vec2(arrivedIndex, 17.0));
      float isPulse = step(0.78, arrivedSeed);
      float age = fract(0.32 - blockPhase);
      float fade = (1.0 - age) * (1.0 - age);
      // Ponto quente: núcleo aceso que pisca quando o pulso bate e esmaece até pontos, sem sorteio por casa.
      float glow = exp(-radius * radius * 5.0) * (1.0 + 0.6 * isPulse * fade * fade);
      impactGlow = glow * step(0.12, glow);
      // Onda: anel no plano da face que nasce no contato e corre pela face com espessura de ~1 célula na tela.
      float waveOffset = abs(radius - (0.15 + age * 1.6)) / max(radiusGradientLength * uCell, 0.0001);
      impactWave = (1.0 - smoothstep(0.3, 0.7, waveOffset)) * fade * isPulse * 1.3;
      impactInk = mix(vec3(1.0, 0.99, 0.96), getPulseInk(arrivedSeed), isPulse * max(fade, step(glow, impactWave)));
      impact = max(impactGlow * 1.9, impactWave * 1.6) * faceMask * hasPrism * uImpactAmount * uIntensity;
    }
  }
  // Luz dentro do vidro: liga o contato na face de entrada (uInnerFrom) à saída do leque (uInnerTo),
  // um fio fino só sobre a máscara do prisma, com o candle que acabou de entrar atravessando até a saída.
  float innerLight = 0.0;
  float innerPulse = 0.0;
  float innerPulseSeed = 0.0;
  vec2 innerAlong = vec2(1.0, 0.0);
  if (uInnerAmount > 0.001 && hasPrism > 0.5) {
    vec2 innerPath = uInnerTo - uInnerFrom;
    float innerLength = max(length(innerPath), 1.0);
    innerAlong = innerPath / innerLength;
    vec2 fromEntry = home - uInnerFrom;
    float innerProgress = dot(fromEntry, innerAlong) / innerLength;
    float innerAside = abs(dot(fromEntry, vec2(-innerAlong.y, innerAlong.x)));
    float innerCore = 1.0 - smoothstep(uCell * 0.45, uCell * 0.95, innerAside);
    float innerEnds = step(-0.5 * uCell / innerLength, innerProgress) * step(innerProgress, 1.0 + 0.5 * uCell / innerLength);
    float innerPhase = (BEAM_LENGTH_WORLD - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
    float innerBlock = fract(innerPhase);
    innerPulseSeed = cellHash(vec2(floor(innerPhase) + step(0.32, innerBlock), 17.0));
    float innerAge = fract(0.32 - innerBlock);
    // A cabeça do candle cruza o vidro no primeiro terço do bloco e deixa um rastro curto.
    float head = innerAge * 3.0 - innerProgress;
    innerPulse = step(0.78, innerPulseSeed) * smoothstep(-0.08, 0.0, head) * (1.0 - smoothstep(0.0, 0.35, head));
    // Com a face de saída de costas o leque nasce atrás do vidro: o fio segue o raio central até a silhueta.
    vec2 fromExit = home - uInnerTo;
    float tailAlong = dot(fromExit, uInnerTailDirection);
    float tailAside = abs(dot(fromExit, vec2(-uInnerTailDirection.y, uInnerTailDirection.x)));
    float tailCore = (1.0 - smoothstep(uCell * 0.45, uCell * 0.95, tailAside)) * step(0.0, tailAlong) * uInnerTailAmount;
    if (tailCore > innerCore * innerEnds) {
      innerAlong = uInnerTailDirection;
      innerCore = tailCore;
      innerEnds = 1.0;
      innerPulse = 0.0;
    }
    float innerFlicker = 0.75 + 0.25 * sin(uTime * (1.5 + 2.0 * seed) + seed * 31.0);
    innerLight = innerCore * innerEnds * hasPrism * (0.42 * innerFlicker + 0.7 * innerPulse) * uInnerAmount * uIntensity;
  }
  bool isImpact = impact > max(beamLight, innerLight);
  bool isInner = !isImpact && innerLight > beamLight;
  vLight = max(max(beamLight, impact), innerLight);
  if (vLight < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  // Pulsos: blocos em unidades do mundo correndo para o prisma em velocidade constante.
  float pulsePhase = (worldDistance - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
  float pulseIndex = floor(pulsePhase);
  float pulseSeed = cellHash(vec2(pulseIndex, 17.0));
  float inPulse = fract(pulsePhase);
  float pulse = step(0.78, pulseSeed) * smoothstep(0.0, 0.25, inPulse) * (1.0 - smoothstep(0.35, 0.65, inPulse));
  vInk = getPulseInk(pulseSeed);
  vInk = mix(vec3(1.0, 0.99, 0.96), vInk, pulse);
  float flicker = 0.5 + 0.5 * sin(uTime * (2.0 + 3.0 * seed) + seed * 40.0);
  vBrightness = clamp(core * (0.7 + 0.2 * flicker) + pulse * 0.3, 0.0, 1.0);
  // Borda fraca: ponto; núcleo: traço no sentido da luz; pulso: + e *.
  vEnergy = clamp(mix(smoothstep(0.25, 0.8, core) * 0.7, 0.95, pulse) + (fract(seed * 7.13) - 0.5) * 0.15, 0.0, 1.0);
  // Na espinha, trecho reto vira - (ou |) e degrau vira \ ou /: a linha não fica serrilhada.
  vec2 straightFlow = isFlat ? vec2(sign(along.x), 0.0) : vec2(0.0, sign(along.y));
  vec2 spineFlow = isStair ? vec2(sign(along.x), sign(along.y)) : straightFlow;
  vFlow = spine > 0.5 ? spineFlow : along;
  if (isInner) {
    // Fio contido (ponto e traço no sentido da luz); o candle que passa acende + na cor dele.
    vInk = mix(vec3(1.0, 0.99, 0.96), getPulseInk(innerPulseSeed), innerPulse);
    vBrightness = clamp(0.55 + 0.45 * innerPulse, 0.0, 1.0);
    vEnergy = clamp(mix(0.45, 0.95, innerPulse) + (fract(seed * 7.13) - 0.5) * 0.2, 0.0, 1.0);
    vFlow = innerAlong;
  }
  if (isImpact) {
    // Núcleo: + e * aceso; halo: pontos; onda: traço tangente à elipse na tela.
    bool isWave = impactWave > impactGlow;
    vInk = impactInk;
    vBrightness = clamp(max(impactGlow, impactWave) * (0.8 + 0.2 * flicker), 0.0, 1.0);
    vEnergy = isWave ? 0.6 : clamp(smoothstep(0.15, 0.85, impactGlow) + (fract(seed * 7.13) - 0.5) * 0.15, 0.0, 1.0);
    vFlow = isWave ? vec2(-impactGradient.y, impactGradient.x) : along;
  }
  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid) * uScatterAmount;
  vScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  vec2 screen = home + state.xy;
  gl_Position = vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uCell;
}
`

export const BEAM_CELL_FRAGMENT = /* glsl */ `
uniform float uCell;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vLight;
varying float vScatter;
varying vec3 vInk;
${GLSL_GLYPH}
void main() {
  vec2 cellPoint = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  float coverage = glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow, 1.2 / uCell);
  if (coverage < 0.01) discard;
  float level = (0.6 + 0.8 * vBrightness) * vLight * (1.0 + 0.45 * vScatter);
  gl_FragColor = vec4(vInk * coverage * level, 1.0);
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
${IRIDESCENCE}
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
  float near = smoothstep(0.0, 0.05, distanceFromExit);
  float falloff = 1.0 / (1.0 + distanceFromExit * 0.06);
  float far = smoothstep(1.0, 0.55, along);
  float light = edges * near * falloff * far * sheen * (0.55 + 0.45 * smoke) * uIntensity;
  gl_FragColor = vec4(color * light, 1.0);
}
`
