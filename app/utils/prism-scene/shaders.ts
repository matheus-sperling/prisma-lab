// GLSL da cena da landing: o véu do texto, o prisma e o leque do espectro em ASCII (glifos que o
// cursor sopra) e o feixe de luz, sobre fundo preto sólido (#07080a).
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

/**
 * Feixe de luz em ASCII, na mesma grade e no mesmo tamanho dos glifos do prisma e do leque: uma faixa
 * de uma a duas células do começo (uFrom) à face do prisma (uTo), em px do buffer (y para cima).
 * Os dados de mercado correm por ela como pulsos que acendem os glifos (+ e *), alguns no verde e no
 * vermelho dos candles. Casa com metal (uPrism) fica de fora: a luz para na silhueta e nada entra no
 * prisma. Quando a face de entrada está virada para a câmera (uFacing), o trecho até o ponto de
 * entrada (uReach) passa por cima dela, e a luz chega ao meio da face em vez de parar na borda.
 * Onde a luz toca o prisma há um impacto (raio uImpactRadius em px): um ponto quente que esmaece em
 * pontos, centrado no contato, e, a cada pulso que chega, uma onda na cor do pulso que se espalha pela
 * face e some (essa só sobre o prisma).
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
uniform float uFacing;
uniform float uImpactRadius;
uniform float uTime;
uniform float uIntensity;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vLight;
varying float vScatter;
varying vec3 vInk;
${CELL_HASH}
// Verde e vermelho saturados: com a mistura aditiva, cada canal satura sozinho e a cor não lava para o branco.
const int IMPACT_SEARCH_STEPS = 64;
const int IMPACT_REFINE_STEPS = 7;
bool isPrismAt(vec2 point) {
  vec2 screenCoordinate = point / uResolution;
  if (any(lessThan(screenCoordinate, vec2(0.0))) || any(greaterThan(screenCoordinate, vec2(1.0)))) return false;
  return texture2D(uPrism, screenCoordinate).a > 0.02;
}
vec3 getPulseInk(float pulseSeed) {
  return pulseSeed > 0.9 ? vec3(1.0, 0.16, 0.24) : pulseSeed > 0.78 ? vec3(0.22, 1.0, 0.36) : vec3(1.0, 0.99, 0.96);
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
  float width = uCell * mix(0.35, 1.3, clamp(progress, 0.0, 1.0));
  float core = max(spine, exp(-aside * aside / (width * width)));
  float seed = cellHash(cellIndex);
  // Faixa cheia no eixo; nas bordas, cada casa acende ou não pelo sorteio: a luz se desfaz em grãos.
  float isLit = step(seed, core * 1.25);
  float reachProgress = dot(uReach - uFrom, along) / pathLength;
  float isOverFace = uFacing * step(progress, reachProgress);
  float hasPrism = 1.0 - step(texture2D(uPrism, home / uResolution).a, 0.02);
  float isOutside = max(1.0 - hasPrism, isOverFace);
  float ends = smoothstep(0.0, 0.2, progress) * step(progress, 1.0);
  float beamLight = core * isLit * isOutside * ends * uIntensity;
  // Impacto: centrado na ponta visível do feixe. Ela é o primeiro ponto do caminho que cai sobre o
  // vidro na tela (onde a luz some na silhueta), achado na própria máscara do prisma para bater com o
  // desenho; com a face de entrada à vista, a luz passa por cima dela e a ponta é o ponto de entrada.
  float lastOutside = 0.0;
  float firstCovered = -1.0;
  for (int index = 1; index <= IMPACT_SEARCH_STEPS; index++) {
    float amount = float(index) / float(IMPACT_SEARCH_STEPS);
    if (isPrismAt(uFrom + path * amount)) {
      firstCovered = amount;
      break;
    }
    lastOutside = amount;
  }
  if (firstCovered > 0.0) {
    for (int index = 0; index < IMPACT_REFINE_STEPS; index++) {
      float middle = (lastOutside + firstCovered) * 0.5;
      if (isPrismAt(uFrom + path * middle)) firstCovered = middle;
      else lastOutside = middle;
    }
  }
  float hasEdge = step(0.0, firstCovered);
  vec2 impactCenter = mix(uFrom + path * max(firstCovered, 0.0), uReach, max(uFacing, 1.0 - hasEdge));
  float impactAmount = max(hasEdge, uFacing);
  vec2 fromCenter = home - impactCenter;
  float radius = length(fromCenter) / max(uImpactRadius, uCell);
  // Pulso que chegou por último: na entrada, a faixa (lane) desce com o tempo; o meio do bloco de 7
  // casas passa em fract = 0,5. A idade vai de 0 a 1 até o meio do bloco seguinte (7/9 s).
  float entryLane = dot(impactCenter - uFrom, along) / uCell - uTime * 9.0;
  float blockPhase = fract(entryLane / 7.0);
  float arrivedIndex = floor(entryLane / 7.0) + step(0.5, blockPhase);
  float arrivedSeed = cellHash(vec2(arrivedIndex, 17.0));
  float isPulse = step(0.45, arrivedSeed);
  float age = fract(0.5 - blockPhase);
  float fade = (1.0 - age) * (1.0 - age);
  // Ponto quente: núcleo aceso que pisca quando o pulso bate e esmaece até pontos, sem sorteio por
  // casa (o sorteio fazia as casas acenderem e apagarem ao rolar a página).
  float glow = exp(-radius * radius * 5.0) * (1.0 + 0.6 * isPulse * fade * fade);
  float impactGlow = glow * step(0.12, glow);
  // Onda: um anel que nasce no ponto de contato e corre pela face enquanto apaga.
  float waveOffset = abs(radius - (0.15 + age * 1.6)) * max(uImpactRadius, uCell) / uCell;
  float impactWave = (1.0 - smoothstep(0.3, 0.7, waveOffset)) * fade * isPulse * 1.3;
  vec2 impactGradient = fromCenter / max(length(fromCenter), 0.0001);
  vec3 impactInk = mix(vec3(1.0, 0.99, 0.96), getPulseInk(arrivedSeed), isPulse * max(fade, step(glow, impactWave)));
  // O ponto quente fica inteiro, centrado no contato (cortado na silhueta, sobrava só a metade de
  // dentro e o feixe parecia bater no canto dele); a onda corre só sobre o vidro.
  float impact = max(impactGlow * 1.9, impactWave * 1.6 * hasPrism) * impactAmount * uIntensity;
  bool isImpact = impact > beamLight;
  vLight = max(beamLight, impact);
  if (vLight < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  // Pulsos: blocos de algumas células correndo para o prisma, cada um com seu sorteio de cor.
  float lane = progress * pathLength / uCell - uTime * 9.0;
  float pulseIndex = floor(lane / 7.0);
  float pulseSeed = cellHash(vec2(pulseIndex, 17.0));
  float inPulse = fract(lane / 7.0);
  float pulse = step(0.45, pulseSeed) * smoothstep(0.0, 0.25, inPulse) * smoothstep(0.65, 0.35, inPulse);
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
  if (isImpact) {
    // Núcleo: + e * aceso; halo: pontos; onda: traço tangente a ela.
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
