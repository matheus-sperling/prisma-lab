// GLSL da cena da landing: o véu do texto, o prisma e o leque do espectro em ASCII (glifos que o
// cursor sopra) e o feixe de luz, sobre fundo preto sólido (#07080a).
// O feixe e o leque são luz atravessando uma névoa: o brilho é modulado por ruído.
import { GLSL_GLYPH } from '../candle-fabric/shader'
import { BEAM_LENGTH, BEAM_PULSE_BLOCK, BEAM_PULSE_SPEED, CANDLE_SLOTS } from './model'
import {
  RULE_DATA_SAMPLES,
  RULE_PRICE_MAX_V,
  RULE_PRICE_MIN_V,
  RULE_RSI_MAX_V,
  RULE_RSI_MIN_V,
  TIMELINE_SLOTS,
} from './stage-ascii'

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
 * O foco (uFocus, em uv) escurece também o resto da cena em volta do que a parada descreve, num
 * círculo suave corrigido pela proporção da tela (uFocusAspect), na força uFocusStrength.
 */
export const VEIL_FRAGMENT = /* glsl */ `
uniform float uIsNarrow;
uniform float uAmount;
uniform vec2 uFocus;
uniform float uFocusStrength;
uniform float uFocusAspect;
varying vec2 vUv;
void main() {
  float side = vUv.x < 0.38 ? mix(0.82, 0.35, vUv.x / 0.38) : mix(0.35, 0.0, clamp((vUv.x - 0.38) / 0.22, 0.0, 1.0));
  float bottom = mix(0.7, 0.0, clamp(vUv.y / 0.22, 0.0, 1.0));
  float wide = 1.0 - (1.0 - side) * (1.0 - bottom) * 0.8;
  float narrow = vUv.y < 0.45 ? mix(0.92, 0.6, vUv.y / 0.45) : mix(0.6, 0.0, clamp((vUv.y - 0.45) / 0.25, 0.0, 1.0));
  float focusDistance = length((vUv - uFocus) * vec2(uFocusAspect, 1.0));
  float focusShade = smoothstep(0.2, 0.62, focusDistance) * 0.5 * uFocusStrength;
  float opacity = (1.0 - (1.0 - mix(wide, narrow, uIsNarrow)) * (1.0 - focusShade)) * uAmount;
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
// Explosão de grãos do sinal de compra ou venda: origem xy, raio da frente da onda, aceleração (px do buffer).
uniform vec4 uBurst;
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
  // Onda de choque: na frente do anel, cada grão é arremessado para fora num ângulo e força um pouco
  // diferentes, e vira areia solta em vez de um anel rígido.
  if (uBurst.w > 0.0) {
    vec2 fromBurst = position - uBurst.xy;
    float burstReach = length(fromBurst);
    float bandOffset = (burstReach - uBurst.z) / (uCell * 5.0);
    float band = exp(-bandOffset * bandOffset);
    vec2 burstDirection = burstReach > 0.001 ? fromBurst / burstReach : vec2(0.0);
    vec2 swirl = vec2(-burstDirection.y, burstDirection.x) * (seed - 0.5) * 0.8;
    velocity += (burstDirection + swirl) * uBurst.w * band * (0.6 + 0.8 * seed) * uDelta;
  }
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
 * cada célula da grade vira um glifo com casa própria. Na parada #prisma (uRulePulse.w > 0), as
 * células internas da silhueta metálica se reorganizam em O(1) lendo uRuleData (64×2) para gravar
 * Preço, EMA(50), Bollinger(20, 2) e RSI(14) com as faixas 30 e 70, tocadas em replay (uRulePlayback):
 * um cursor varre as barras e, ao cruzar cada sinal, acende a mira de VENDA ou COMPRA e faz a face
 * do prisma piscar em vermelho ou verde com uma onda saindo do sinal (uRuleFlash, uRuleFlashOrigin),
 * preservando a borda de cromo, o recorte das etiquetas (uLabelMask) e o sopro do cursor (uState).
 */
export const ASCII_PARTICLE_VERTEX = /* glsl */ `
uniform sampler2D uPrism;
uniform sampler2D uState;
uniform sampler2D uLabelMask;
uniform sampler2D uRuleData;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform vec4 uRuleRect;
uniform vec4 uRuleReveal;
uniform vec4 uRulePulse;
uniform vec4 uRuleMetrics;
uniform vec4 uRuleSignals;
uniform vec4 uRuleSellMetrics;
uniform vec4 uRulePlayback;
uniform vec4 uRuleFlash;
uniform vec4 uRuleFlashOrigin;
// Centro (xy) e meia largura/altura (zw) das cápsulas de VENDA e COMPRA, em px do buffer.
uniform vec4 uRuleSellLabel;
uniform vec4 uRuleBuyLabel;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vAlpha;
varying float vScatter;
varying vec3 vInk;
varying float vLevel;
${CELL_HASH}
const float RULE_SAMPLES = ${glslFloat(RULE_DATA_SAMPLES)};
const float RULE_PRICE_MIN = ${glslFloat(RULE_PRICE_MIN_V)};
const float RULE_PRICE_SPAN = ${glslFloat(RULE_PRICE_MAX_V - RULE_PRICE_MIN_V)};
const float RULE_RSI_MIN = ${glslFloat(RULE_RSI_MIN_V)};
const float RULE_RSI_SPAN = ${glslFloat(RULE_RSI_MAX_V - RULE_RSI_MIN_V)};
float getLuminance(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
// Opacidade de um sinal do replay: nasce quando o cursor cruza a barra e some no fim do ciclo.
float getSignalShown(float age) { return age < 0.0 ? 0.0 : smoothstep(0.0, 0.18, age) * uRulePlayback.w; }
// Estouro de faíscas em volta da palavra do sinal: raios que disparam do contorno da cápsula, um anel
// elíptico que se abre atrás deles com células que piscam e, no começo, um clarão colado na palavra.
float getLabelSpark(vec2 cellIndex, vec2 home, vec4 label, float age) {
  if (age < 0.0 || age > 1.5 || label.z < 1.0) return 0.0;
  vec2 relative = (home - label.xy) / label.zw;
  float radial = length(relative);
  float front = 1.0 + age * 5.5;
  // Anel principal e um eco mais lento atrás dele.
  float ringOffset = (radial - front) / 0.55;
  float echoOffset = (radial - (1.0 + age * 3.0)) / 0.4;
  float twinkle = step(0.3, cellHash(cellIndex + floor(age * 14.0) * 7.31));
  float ring = max(exp(-ringOffset * ringOffset), 0.7 * exp(-echoOffset * echoOffset)) * twinkle;
  // Raios: 14 fatias de ângulo com largura sorteada; cada um é um traço que vai da palavra até a frente.
  float angle = atan(relative.y, relative.x) / 6.2832 * 14.0;
  float spoke = floor(angle);
  float spokeWidth = 0.12 + 0.18 * cellHash(vec2(spoke, 3.7));
  float spokeReach = front * (0.75 + 0.35 * cellHash(vec2(spoke, 9.1)));
  float ray = step(abs(fract(angle) - 0.5), spokeWidth)
    * step(radial, spokeReach) * smoothstep(spokeReach * 0.35, spokeReach, radial);
  float flashCore = (1.0 - smoothstep(0.05, 0.35, age)) * (1.0 - smoothstep(1.2, 2.4, radial));
  float fade = 1.0 - smoothstep(0.8, 1.5, age);
  return min(1.0, max(max(ring, ray), flashCore)) * fade * step(1.0, radial);
}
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
  // Tinta padrão do cromo líquido (frio nas sombras, puxando ao verde da marca nas altas luzes).
  vInk = mix(vec3(0.62, 0.66, 0.72), vec3(0.86, 0.97, 0.76), smoothstep(0.55, 1.0, vEnergy));
  vInk = mix(vInk, vec3(0.95, 0.96, 0.9), vScatter * 0.6);
  vLevel = (0.55 + 0.95 * vEnergy) * (1.0 + 0.45 * vScatter);

  float stageStrength = uRulePulse.w;
  // Quanto a célula está dentro da janela do gráfico: ali os glifos não voam com o sopro nem com a
  // explosão do sinal, para as curvas, as miras e os rótulos ficarem legíveis.
  float chartHold = 0.0;
  // Tremor do cromo no impacto de cada sinal (px do buffer), fora da janela do gráfico.
  vec2 tremor = vec2(0.0);
  if (stageStrength > 0.001 && uRuleRect.z > 1.0 && uRuleRect.w > 1.0) {
    float labelClear = 1.0 - clamp(texture2D(uLabelMask, homeUv).r, 0.0, 1.0);
    vec2 local = (home - uRuleRect.xy) / uRuleRect.zw;
    float cellU = uCell / uRuleRect.z;
    float cellV = uCell / uRuleRect.w;
    float inHorizontal = smoothstep(-cellU * 5.0, cellU * 4.0, local.x) * (1.0 - smoothstep(1.0 - cellU * 4.0, 1.0 + cellU * 5.0, local.x));
    float inVertical = smoothstep(-cellV * 5.0, cellV * 4.0, local.y) * (1.0 - smoothstep(1.0 - cellV * 4.0, 1.0 + cellV * 5.0, local.y));
    float innerMask = inHorizontal * inVertical * stageStrength;
    chartHold = innerMask;

    // Acalma o cromo suavemente atrás da janela gravada (sem borda retangular dura) para o gráfico brilhar.
    vLevel *= mix(1.0, 0.22, innerMask);
    vEnergy = mix(vEnergy, min(vEnergy, 0.28), innerMask);

    float signalU = uRulePulse.x;
    float signalPriceV = RULE_PRICE_MIN + uRulePulse.y * RULE_PRICE_SPAN;
    float signalEmaV = RULE_PRICE_MIN + uRuleMetrics.x * RULE_PRICE_SPAN;
    float signalRsiV = RULE_RSI_MIN + uRuleMetrics.y * RULE_RSI_SPAN;
    float thresholdV = RULE_RSI_MIN + uRuleMetrics.z * RULE_RSI_SPAN;
    // Alinha o eixo do sinal a exatamente 1 coluna da grade ASCII (sem duplicar traços entre duas colunas).
    float signalCellX = floor((uRuleRect.x + signalU * uRuleRect.z) / uCell);
    float signalPriceCellY = floor((uRuleRect.y + signalPriceV * uRuleRect.w) / uCell);
    float signalRsiCellY = floor((uRuleRect.y + signalRsiV * uRuleRect.w) / uCell);
    bool isSignalColumn = abs(cellIndex.x - signalCellX) < 0.5;
    float buyShown = getSignalShown(uRulePlayback.z);
    float buyAge = max(uRulePlayback.z, 0.0);

    float sellU = uRuleSignals.x;
    float sellPriceV = RULE_PRICE_MIN + uRuleSignals.y * RULE_PRICE_SPAN;
    float sellRsiV = RULE_RSI_MIN + uRuleSellMetrics.x * RULE_RSI_SPAN;
    float overboughtV = RULE_RSI_MIN + uRuleSellMetrics.y * RULE_RSI_SPAN;
    float sellCellX = floor((uRuleRect.x + sellU * uRuleRect.z) / uCell);
    float sellPriceCellY = floor((uRuleRect.y + sellPriceV * uRuleRect.w) / uCell);
    float sellRsiCellY = floor((uRuleRect.y + sellRsiV * uRuleRect.w) / uCell);
    bool isSellColumn = abs(cellIndex.x - sellCellX) < 0.5;
    float sellShown = getSignalShown(uRulePlayback.y);
    float sellAge = max(uRulePlayback.y, 0.0);

    float headU = uRulePlayback.x;
    float headCellX = floor((uRuleRect.x + headU * uRuleRect.z) / uCell);

    bool hasMark = false;
    vec3 artInk = vInk;
    float artBrightness = vBrightness;
    float artEnergy = vEnergy;
    vec2 artFlow = vFlow;
    float artLevel = 0.0;

    if (local.x >= 0.0 && local.x <= 1.0 && local.y >= 0.0 && local.y <= 1.0) {
      float chartReveal = uRuleReveal.x;
      float rsiReveal = uRuleReveal.y;
      float emaReveal = uRuleReveal.z;
      float signalReveal = uRuleReveal.w;
      float curvePos = clamp(local.x, 0.0, 1.0) * (RULE_SAMPLES - 1.0);
      float colA = floor(curvePos);
      float colB = min(colA + 1.0, RULE_SAMPLES - 1.0);
      float blendU = curvePos - colA;
      vec4 row0 = mix(
        texture2D(uRuleData, vec2((colA + 0.5) / RULE_SAMPLES, 0.25)),
        texture2D(uRuleData, vec2((colB + 0.5) / RULE_SAMPLES, 0.25)),
        blendU
      );
      vec4 row1A = texture2D(uRuleData, vec2((colA + 0.5) / RULE_SAMPLES, 0.75));
      vec4 row1B = texture2D(uRuleData, vec2((colB + 0.5) / RULE_SAMPLES, 0.75));
      vec4 row1 = mix(row1A, row1B, blendU);

      float priceV = RULE_PRICE_MIN + row0.r * RULE_PRICE_SPAN;
      float emaV = RULE_PRICE_MIN + row0.g * RULE_PRICE_SPAN;
      float upperV = RULE_PRICE_MIN + row0.b * RULE_PRICE_SPAN;
      float lowerV = RULE_PRICE_MIN + row0.a * RULE_PRICE_SPAN;
      float rsiV = RULE_RSI_MIN + row1.r * RULE_RSI_SPAN;
      float priceSlope = (row1.g - 0.5) * 2.0;
      float emaSlope = (row1.b - 0.5) * 2.0;
      // Zona do RSI pela coluna mais próxima (sem misturar os códigos 128 e 255).
      float zone = blendU < 0.5 ? row1A.a : row1B.a;
      float isRsiHigh = step(0.3, zone) * (1.0 - step(0.75, zone));
      float isRsiLow = step(0.75, zone);
      // À direita do cursor do replay, o dado ainda é "futuro": curvas a meio brilho.
      float futureDim = cellIndex.x > headCellX + 0.5 ? 0.48 : 1.0;
      float drawGate = step(local.x, chartReveal + 0.02) * smoothstep(0.0, 0.15, chartReveal) * futureDim;

      // 1. Nuvem de Bollinger em pontos lilases sutis (envelopa o preço sem competir com a curva principal).
      if (drawGate > 0.01 && local.y >= lowerV - cellV * 0.55 && local.y <= upperV + cellV * 0.55) {
        bool isBandEdge = abs(local.y - upperV) < cellV * 0.52 || abs(local.y - lowerV) < cellV * 0.52;
        bool isChecker = mod(cellIndex.x + cellIndex.y, 2.0) < 0.5;
        if (isBandEdge || isChecker) {
          hasMark = true;
          artInk = vec3(0.73, 0.62, 0.96);
          artBrightness = isBandEdge ? 0.38 : 0.18;
          artEnergy = 0.22;
          artFlow = vec2(1.0, 0.0);
          artLevel = (isBandEdge ? 0.56 : 0.22) * drawGate;
        }
      }

      // 2. Separador horizontal discreto entre a faixa de preço e o RSI(14).
      if (chartReveal > 0.01 && abs(local.y - 0.335) < cellV * 0.5 && mod(cellIndex.x, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(0.55, 0.60, 0.68);
        artBrightness = 0.42;
        artEnergy = 0.54;
        artFlow = vec2(1.0, 0.0);
        artLevel = 0.40 * chartReveal;
      }

      // 3. Limiares tracejados do RSI: 30 (sobrevenda, frio) e 70 (sobrecompra, puxando ao vermelho).
      if (chartReveal > 0.01 && abs(local.y - thresholdV) < cellV * 0.52 && mod(cellIndex.x, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(0.72, 0.76, 0.84);
        artBrightness = 0.48;
        artEnergy = 0.54;
        artFlow = vec2(1.0, 0.0);
        artLevel = 0.54 * chartReveal;
      }
      if (chartReveal > 0.01 && abs(local.y - overboughtV) < cellV * 0.52 && mod(cellIndex.x, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(0.86, 0.72, 0.76);
        artBrightness = 0.48;
        artEnergy = 0.54;
        artFlow = vec2(1.0, 0.0);
        artLevel = 0.54 * chartReveal;
      }

      // 3b. Cursor do replay: coluna pontilhada fria de 1 célula, por baixo das curvas.
      if (headU < 0.999 && chartReveal > 0.99 && abs(cellIndex.x - headCellX) < 0.5 && mod(cellIndex.y, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(0.60, 0.76, 0.92);
        artBrightness = 0.52;
        artEnergy = 0.5;
        artFlow = vec2(0.0, 1.0);
        artLevel = 0.62 * uRulePlayback.w;
      }

      // 4. Colunas verticais pontilhadas em 1 célula exata alinhando Preço e RSI na barra de cada sinal.
      float buyColumnLevel = signalReveal * buyShown;
      if (buyColumnLevel > 0.01 && isSignalColumn && local.y >= signalRsiV && local.y <= signalPriceV && mod(cellIndex.y, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(0.74, 0.94, 0.46);
        artBrightness = 0.58;
        artEnergy = 0.56;
        artFlow = vec2(0.0, 1.0);
        artLevel = 0.78 * buyColumnLevel;
      }
      float sellColumnLevel = signalReveal * sellShown;
      if (sellColumnLevel > 0.01 && isSellColumn && local.y >= sellRsiV && local.y <= sellPriceV && mod(cellIndex.y, 2.0) < 0.5) {
        hasMark = true;
        artInk = vec3(1.0, 0.56, 0.62);
        artBrightness = 0.58;
        artEnergy = 0.56;
        artFlow = vec2(0.0, 1.0);
        artLevel = 0.78 * sellColumnLevel;
      }

      // 5. Curva RSI(14): prata no meio, verde-limão na sobrevenda (< 30) e vermelho na sobrecompra (> 70).
      if (drawGate > 0.01 && abs(local.y - rsiV) < cellV * 0.62) {
        float lowLit = isRsiLow * rsiReveal;
        float highLit = isRsiHigh * rsiReveal;
        float zoneLit = max(lowLit, highLit);
        hasMark = true;
        artInk = mix(mix(vec3(0.84, 0.87, 0.92), vec3(0.74, 0.95, 0.44), lowLit), vec3(1.0, 0.56, 0.62), highLit);
        artBrightness = mix(0.66, 0.95, zoneLit);
        artEnergy = mix(0.58, 0.84, zoneLit);
        artFlow = vec2(1.0, 0.0);
        artLevel = mix(0.92, 1.40, zoneLit) * drawGate;
      }

      // 6. EMA(50) em traços ciano orientados pelo declive real da média.
      if (drawGate > 0.01 && abs(local.y - emaV) < cellV * 0.60) {
        hasMark = true;
        artInk = vec3(0.53, 0.85, 0.96);
        artBrightness = 0.80;
        artEnergy = 0.60;
        artFlow = normalize(vec2(1.0, emaSlope));
        artLevel = (1.12 + 0.24 * emaReveal) * drawGate;
      }

      // 7. Curva de preço principal em traços brancos orientados pelo declive real.
      if (drawGate > 0.01 && abs(local.y - priceV) < cellV * 0.66) {
        hasMark = true;
        artInk = vec3(0.97, 0.99, 1.0);
        artBrightness = 0.95;
        artEnergy = 0.64;
        artFlow = normalize(vec2(1.0, priceSlope));
        artLevel = 1.46 * drawGate;
      }

      // 8. Destaque da condição Preço > EMA(50) na coluna exata da compra.
      float emaHighlight = emaReveal * buyShown;
      if (emaHighlight > 0.01 && isSignalColumn && local.y >= signalEmaV && local.y <= signalPriceV) {
        hasMark = true;
        artInk = vec3(0.74, 0.95, 0.44);
        artBrightness = 0.88;
        artEnergy = 0.62;
        artFlow = vec2(0.0, 1.0);
        artLevel = 1.32 * emaHighlight;
      }

      // 9. Miras * exatas em 1 célula no preço e no RSI de cada sinal. Ao acender, o halo nasce
      // largo e encolhe até a cruz de 1 célula em ~0,4 s (o "pop" do sinal).
      float pulseBeat = 0.90 + 0.10 * sin(uRuleMetrics.w * 4.2);
      float buyHalo = 1.15 + 2.4 * exp(-buyAge / 0.16);
      float sellHalo = 1.15 + 2.4 * exp(-sellAge / 0.16);
      float distPriceSig = length(cellIndex - vec2(signalCellX, signalPriceCellY));
      float distRsiSig = length(cellIndex - vec2(signalCellX, signalRsiCellY));
      float distPriceSell = length(cellIndex - vec2(sellCellX, sellPriceCellY));
      float distRsiSell = length(cellIndex - vec2(sellCellX, sellRsiCellY));
      float buyMarker = signalReveal * buyShown;
      float sellMarker = signalReveal * sellShown;
      if (sellMarker > 0.01 && distPriceSell < sellHalo) {
        bool isCore = distPriceSell < 0.5;
        hasMark = true;
        artInk = isCore ? vec3(1.0, 0.72, 0.76) : vec3(1.0, 0.48, 0.56);
        artBrightness = isCore ? 1.0 : 0.45;
        artEnergy = isCore ? 0.95 : 0.28;
        artFlow = vec2(1.0, 0.0);
        artLevel = (isCore ? 1.85 : 0.85) * pulseBeat * sellMarker;
      }
      if (sellMarker > 0.01 && distRsiSell < 0.5) {
        hasMark = true;
        artInk = vec3(1.0, 0.62, 0.68);
        artBrightness = 1.0;
        artEnergy = 0.95;
        artFlow = vec2(1.0, 0.0);
        artLevel = 1.65 * sellMarker;
      }
      if (buyMarker > 0.01 && distPriceSig < buyHalo) {
        bool isCore = distPriceSig < 0.5;
        hasMark = true;
        artInk = isCore ? vec3(0.86, 1.0, 0.58) : vec3(0.72, 0.94, 0.42);
        artBrightness = isCore ? 1.0 : 0.45;
        artEnergy = isCore ? 0.95 : 0.28;
        artFlow = vec2(1.0, 0.0);
        artLevel = (isCore ? 1.85 : 0.85) * pulseBeat * buyMarker;
      }
      float buyRsiMarker = rsiReveal * buyShown;
      if (buyRsiMarker > 0.01 && distRsiSig < 0.5) {
        hasMark = true;
        artInk = vec3(0.78, 0.98, 0.48);
        artBrightness = 1.0;
        artEnergy = 0.95;
        artFlow = vec2(1.0, 0.0);
        artLevel = 1.65 * buyRsiMarker;
      }
    }

    // 9b. Faíscas em volta de VENDA (vermelho) e COMPRA (verde) quando o sinal acende, em traços radiais.
    float sellSpark = getLabelSpark(cellIndex, home, uRuleSellLabel, uRulePlayback.y) * uRuleReveal.w;
    float buySpark = getLabelSpark(cellIndex, home, uRuleBuyLabel, uRulePlayback.z) * uRuleReveal.w;
    if (max(sellSpark, buySpark) > 0.02) {
      bool isSellSpark = sellSpark >= buySpark;
      vec4 sparkLabel = isSellSpark ? uRuleSellLabel : uRuleBuyLabel;
      vec2 sparkDirection = normalize((home - sparkLabel.xy) / sparkLabel.zw + vec2(0.0001, 0.0));
      hasMark = true;
      artInk = isSellSpark ? vec3(1.0, 0.12, 0.2) : vec3(0.5, 1.0, 0.12);
      artBrightness = 1.0;
      artEnergy = 0.95;
      artFlow = vec2(-sparkDirection.y, sparkDirection.x);
      artLevel = max(artLevel, 1.6 * max(sellSpark, buySpark));
    }

    if (hasMark) {
      vInk = mix(vInk, mix(artInk, vec3(1.0), vScatter * 0.35), stageStrength);
      vBrightness = mix(vBrightness, artBrightness, stageStrength);
      vEnergy = mix(vEnergy, artEnergy, stageStrength);
      vFlow = normalize(mix(vFlow, artFlow, stageStrength) + vec2(0.0001, 0.0));
      vLevel = mix(vLevel, artLevel * (1.0 + 0.35 * vScatter), stageStrength);
    } else {
      // Dentro da janela do gráfico, a textura do cromo some: o fundo fica limpo para as curvas.
      vLevel *= 1.0 - innerMask;
    }

    // 10. Flash da face a cada sinal: brilho em todo o cromo do prisma somado a uma onda em anel que
    // sai do ponto do sinal e corre até as bordas. Dentro da janela do gráfico fica mais fraco.
    float flashAmount = uRuleFlash.a * stageStrength;
    // Tom que acompanha os grãos arremessados enquanto voam e voltam (some mais devagar que o flash).
    float grainTint = uRuleFlashOrigin.w * stageStrength * vScatter * (1.0 - innerMask);
    if (flashAmount > 0.002 || grainTint > 0.002) {
      // Raio da frente vindo do engine: o anel de cor anda junto com a onda de choque dos grãos.
      float ringRadius = uRuleFlashOrigin.z;
      float ringOffset = (length(home - uRuleFlashOrigin.xy) - ringRadius) / (uCell * 2.6);
      float ring = exp(-ringOffset * ringOffset);
      float flash = clamp(flashAmount * (0.6 + 1.8 * ring) * mix(1.0, 0.4, innerMask), 0.0, 1.0);
      float colorAmount = min(1.0, max(flash * 2.4, grainTint * 3.0));
      vInk = mix(vInk, uRuleFlash.rgb, colorAmount);
      vEnergy = max(vEnergy, max(flash, grainTint) * 0.95);
      vLevel = vLevel * (1.0 + 2.2 * flash + 1.4 * grainTint) + 0.7 * flash;
      // Acima de 1 o canal forte satura e os outros sobem, desbotando o vermelho em rosa:
      // o brilho dos glifos tingidos fica perto de 1.25 para a cor sair pura.
      vLevel = mix(vLevel, min(vLevel, 1.25), colorAmount);
      // Vibração: cada glifo do cromo treme numa fase própria, forte no impacto e sumindo rápido.
      float shake = uCell * 0.9 * flashAmount * flashAmount * (1.0 - innerMask);
      float phase = cellHash(cellIndex) * 6.28318;
      tremor = vec2(sin(uRuleMetrics.w * 71.0 + phase), cos(uRuleMetrics.w * 63.0 + phase * 1.7)) * shake;
    }

    // Recorte O(1) das micro-etiquetas ópticas (EMA(50), RSI(14), 30, COMPRA).
    vLevel *= mix(1.0, labelClear, stageStrength);
    if (vLevel < 0.02) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
  }

  vec2 screen = home + state.xy * (1.0 - chartHold) + tremor;
  gl_Position = vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = uCell;
}
`

export const ASCII_PARTICLE_FRAGMENT = /* glsl */ `
uniform float uCell;
// Parada do prisma: o vidro acende um pouco (0..1).
uniform float uHighlight;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vAlpha;
varying float vScatter;
varying vec3 vInk;
varying float vLevel;
${GLSL_GLYPH}
void main() {
  vec2 cellPoint = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
  // O glifo empurrado continua o mesmo caractere (o da sua casa): só voa e acende.
  float coverage = glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow, 1.2 / uCell);
  float level = vLevel * (1.0 + 0.35 * uHighlight);
  float alpha = coverage * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vInk * level, alpha);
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
// Máscara O(1) das etiquetas no feixe: R = recorte da cápsula, G = filamento do raio, BA = eixo codificado.
uniform sampler2D uLabelMask;
// Parada do teste (#teste): linha do tempo em ASCII esculpida no leque (DataTexture 30×2 RGBA8).
uniform sampler2D uTestData;
uniform vec4 uTestRect;
uniform vec4 uTestReveal;
uniform vec4 uTestMetrics;
uniform vec4 uTestOrderA;
uniform vec4 uTestOrderB;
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
const float TEST_TIMELINE_SLOTS = ${glslFloat(TIMELINE_SLOTS)};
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
  // Canal óptico das 40 etiquetas lido em O(1) da textura de máscara (sem iterar cápsulas por partícula).
  vec4 labelMask = texture2D(uLabelMask, homeUv);
  float labelClear = 1.0 - clamp(labelMask.r, 0.0, 1.0);
  float labelBridge = clamp(labelMask.g, 0.0, 1.0);
  vec2 labelBridgeAxis = labelBridge > 0.004 ? normalize((labelMask.ba - 0.5) / 0.45 + vec2(0.0001, 0.0)) : vec2(1.0, 0.0);
  spectrumBrightness *= labelClear;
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
        float isPulse = step(0.08, arrivedSeed);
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
  float testStrength = uTestMetrics.z;
  bool inTestZone = testStrength > 0.001 && uTestRect.z > 1.0 && uTestRect.w > 1.0;
  vec2 testLocal = inTestZone ? (home - uTestRect.xy) / uTestRect.zw : vec2(-1.0);
  bool nearTestBand = inTestZone && testLocal.x >= -0.06 && testLocal.x <= 1.06 && testLocal.y >= -0.10 && testLocal.y <= 1.10;
  if (max(spectrumLight, exitImpact) < 0.04 && !nearTestBand) {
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
    vFlow = normalize(mix(vFlow, labelBridgeAxis, labelBridge * 0.85) + vec2(0.0001, 0.0));
    vBrightness = spectrumBrightness;
    // Um pouco de sorteio por célula: a luz vira uma mistura de caracteres, não um bloco igual.
    float baseEnergy = clamp(smoothstep(0.2, 0.85, spectrumBrightness) + (seed - 0.5) * 0.35, 0.0, 1.0);
    vEnergy = clamp(mix(baseEnergy * labelClear, 0.62, labelBridge * labelClear), 0.0, 1.0);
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
    vInk = mix(vInk, vec3(1.0), labelBridge * 0.32);
    vLevel = spectrumLevel + labelBridge * labelClear * 0.45;
  }

  // Parada #teste: esculpe a fenda AGORA, os candles de backtest (prata) e os candles vivos da Demo
  // com anéis de ordem concêntricos diretamente nas células do feixe em O(1).
  if (inTestZone) {
    float nowU = uTestMetrics.x;
    float slotCount = max(uTestMetrics.y, TEST_TIMELINE_SLOTS);
    float isLive = uTestMetrics.w;
    float historyReveal = uTestReveal.x;
    float nowReveal = uTestReveal.y;
    float demoReveal = uTestReveal.z;
    float orderReveal = uTestReveal.w;
    float cellU = uCell / uTestRect.z;
    float cellV = uCell / uTestRect.w;

    // À esquerda de AGORA, o fundo colorido do feixe acalma para prata/grafite técnico (memória).
    float bandFadeY = smoothstep(-0.18, 0.08, testLocal.y) * (1.0 - smoothstep(0.92, 1.18, testLocal.y));
    float pastSide = (1.0 - smoothstep(nowU - 0.03, nowU + 0.01, testLocal.x)) * smoothstep(-0.08, 0.02, testLocal.x);
    float pastMix = pastSide * bandFadeY * testStrength * historyReveal;
    float fanLuma = getLuminance(vInk);
    vInk = mix(vInk, mix(vec3(fanLuma), vec3(0.66, 0.70, 0.78), 0.45), pastMix * 0.84);
    vLevel *= mix(1.0, 0.28, pastMix);
    // À direita de AGORA, acalma o miolo do fundo dentro da faixa dos candles para os verdes/vermelhos saltarem.
    float demoSide = smoothstep(nowU + 0.01, nowU + 0.04, testLocal.x) * (1.0 - smoothstep(0.98, 1.06, testLocal.x));
    vLevel *= mix(1.0, 0.34, demoSide * bandFadeY * testStrength * demoReveal);

    bool hasArt = false;
    vec3 artInk = vInk;
    float artBrightness = vBrightness;
    float artEnergy = vEnergy;
    vec2 artFlow = vFlow;
    float artLevel = 0.0;

    // 1. Anéis concêntricos ASCII expandindo-se das 2 ordens da conta Demo (cálculo O(1)).
    if (orderReveal > 0.01 && testLocal.x > nowU && testLocal.x < 1.06 && testLocal.y > -0.04 && testLocal.y < 1.04) {
      float aspectTest = uTestRect.z / max(uTestRect.w, 1.0);
      vec2 ringDiffA = (testLocal - uTestOrderA.xy) * vec2(aspectTest, 1.0);
      float ringDistA = length(ringDiffA);
      float ringRadA = isLive > 0.5 ? 0.035 + fract(uTime * 0.34) * 0.22 : 0.095;
      float ringBandA = (1.0 - smoothstep(0.0, cellV * 1.15, abs(ringDistA - ringRadA))) * (1.0 - smoothstep(0.14, 0.26, ringRadA)) * uTestOrderA.w;

      vec2 ringDiffB = (testLocal - uTestOrderB.xy) * vec2(aspectTest, 1.0);
      float ringDistB = length(ringDiffB);
      float ringRadB = isLive > 0.5 ? 0.035 + fract(uTime * 0.34 + 0.5) * 0.22 : 0.095;
      float ringBandB = (1.0 - smoothstep(0.0, cellV * 1.15, abs(ringDistB - ringRadB))) * (1.0 - smoothstep(0.14, 0.26, ringRadB)) * uTestOrderB.w;

      if (max(ringBandA, ringBandB) > 0.12) {
        bool useA = ringBandA >= ringBandB;
        float ringPower = useA ? ringBandA : ringBandB;
        vec2 radial = normalize((useA ? ringDiffA : ringDiffB) + vec2(0.0001, 0.0));
        bool isOrderBuy = (useA ? uTestOrderA.z : uTestOrderB.z) > 0.5;
        hasArt = true;
        artInk = isOrderBuy ? vec3(0.47, 0.94, 0.72) : vec3(1.0, 0.58, 0.66);
        artBrightness = 0.78 * ringPower;
        artEnergy = 0.34;
        artFlow = vec2(-radial.y, radial.x);
        artLevel = 1.05 * ringPower * orderReveal;
      }
    }

    // 2. Fenda vertical luminosa AGORA cravada em exatamente 1 coluna de células.
    float nowCellX = floor((uTestRect.x + nowU * uTestRect.z) / uCell);
    if (nowReveal > 0.01 && abs(cellIndex.x - nowCellX) < 0.5 && testLocal.y >= 0.08 && testLocal.y <= 0.94) {
      bool isDash = mod(cellIndex.y, 2.0) < 0.5;
      hasArt = true;
      artInk = vec3(0.96, 0.98, 1.0);
      artBrightness = isDash ? 0.95 : 0.58;
      artEnergy = isDash ? 0.62 : 0.32;
      artFlow = vec2(0.0, 1.0);
      artLevel = (isDash ? 1.48 : 0.78) * nowReveal;
    }

    // 3. Candles ASCII alinhados a 1 coluna exata por vela e marcadores * nítidos (sem blocos 2×2).
    if (testLocal.x >= 0.0 && testLocal.x < 1.0 && testLocal.y >= 0.02 && testLocal.y <= 0.96) {
      float slotPos = testLocal.x * slotCount;
      float slotIndex = clamp(floor(slotPos), 0.0, slotCount - 1.0);
      float slotU = (slotIndex + 0.5) / slotCount;
      float slotCenterCellX = floor((uTestRect.x + slotU * uTestRect.z) / uCell);
      float dxCell = abs(cellIndex.x - slotCenterCellX);
      vec4 barGeo = texture2D(uTestData, vec2(slotU, 0.25));
      vec4 barMeta = texture2D(uTestData, vec2(slotU, 0.75));
      if (barMeta.r > 0.5 && dxCell < 0.5) {
        bool isUp = barMeta.g > 0.5;
        bool isDemo = barMeta.b > 0.5;
        bool isForming = isDemo && slotIndex >= slotCount - 1.5;
        float barGate = isDemo
          ? smoothstep(0.0, 0.35, demoReveal * 1.35 - (slotIndex - (slotCount - 6.0)) / 6.0 * 0.55)
          : smoothstep(0.0, 0.35, historyReveal * 1.35 - (slotIndex / max(slotCount - 8.0, 1.0)) * 0.55);

        float bodyLow = barGeo.r;
        float bodyHigh = barGeo.g + (isForming && isLive > 0.5 ? sin(uTime * 2.6) * 0.042 : 0.0);
        float wickLow = barGeo.b;
        float wickHigh = max(barGeo.a, bodyHigh + 0.02);

        if (barGate > 0.02 && testLocal.y >= bodyLow - cellV * 0.35 && testLocal.y <= bodyHigh + cellV * 0.35) {
          hasArt = true;
          if (!isDemo) {
            artInk = isUp ? vec3(0.88, 0.92, 0.98) : vec3(0.58, 0.64, 0.74);
            artBrightness = isUp ? 0.90 : 0.62;
            artEnergy = isUp ? 0.84 : 0.60;
            artFlow = vec2(0.0, 1.0);
            artLevel = (isUp ? 1.32 : 0.86) * barGate;
          }
          else {
            artInk = isForming ? vec3(0.76, 0.97, 0.46) : (isUp ? vec3(0.47, 0.94, 0.72) : vec3(1.0, 0.56, 0.64));
            artBrightness = 0.98;
            artEnergy = 0.85;
            artFlow = vec2(0.0, 1.0);
            artLevel = 1.62 * barGate;
          }
        }
        else if (barGate > 0.02 && testLocal.y >= wickLow - cellV * 0.35 && testLocal.y <= wickHigh + cellV * 0.35) {
          hasArt = true;
          artInk = !isDemo ? vec3(0.70, 0.75, 0.84) : (isForming ? vec3(0.76, 0.97, 0.46) : (isUp ? vec3(0.47, 0.90, 0.68) : vec3(1.0, 0.56, 0.64)));
          artBrightness = isDemo ? 0.72 : 0.48;
          artEnergy = 0.56;
          artFlow = vec2(0.0, 1.0);
          artLevel = (isDemo ? 1.02 : 0.62) * barGate;
        }

        // Marcador * exato em 1 célula (sem blocos duplicados) para sinais de backtest e ordens Demo.
        if (barMeta.a > 0.25) {
          bool isBuyMark = barMeta.a < 0.75;
          float markY = isBuyMark ? clamp(wickLow - 0.075, 0.08, 0.90) : clamp(wickHigh + 0.075, 0.08, 0.90);
          float markCellY = floor((uTestRect.y + markY * uTestRect.w) / uCell);
          float markGate = isDemo ? orderReveal : historyReveal;
          if (markGate > 0.02 && abs(cellIndex.y - markCellY) < 0.5) {
            hasArt = true;
            artInk = isBuyMark ? vec3(0.48, 0.98, 0.74) : vec3(1.0, 0.56, 0.66);
            artBrightness = 1.0;
            artEnergy = 0.95;
            artFlow = vec2(1.0, 0.0);
            artLevel = 1.78 * markGate;
          }
        }
      }
    }

    if (hasArt) {
      float artMix = testStrength * labelClear;
      vInk = mix(vInk, artInk, artMix);
      vBrightness = mix(vBrightness, artBrightness, artMix);
      vEnergy = mix(vEnergy, artEnergy, artMix);
      vFlow = normalize(mix(vFlow, artFlow, artMix) + vec2(0.0001, 0.0));
      vLevel = mix(vLevel, artLevel, artMix);
    }
    else if (max(spectrumLight, exitImpact) < 0.04) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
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
 * Máscara O(1) das até 40 cápsulas das moedas no leque: cada instância desenha a cápsula de recorte
 * (R) e o filamento de entrada/saída ao longo do raio (G) com o eixo codificado em BA, combinadas em
 * MaxEquation num alvo fora da tela que SPECTRUM_PARTICLE_VERTEX consulta uma única vez por célula.
 */
export const LABEL_MASK_VERTEX = /* glsl */ `
uniform vec2 uResolution;
uniform float uCell;
attribute vec2 aCenter;
attribute vec2 aAxis;
attribute vec4 aMetrics;
varying vec2 vLocal;
varying vec4 vMetrics;
varying vec2 vAxis;
void main() {
  if (aMetrics.z <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vLocal = vec2(0.0);
    vMetrics = vec4(0.0);
    vAxis = vec2(1.0, 0.0);
    return;
  }
  float quadHalfLength = aMetrics.x + uCell * 6.5;
  float quadHalfHeight = aMetrics.y + uCell * 1.6;
  vec2 localOffset = vec2(position.x * 2.0 * quadHalfLength, position.y * 2.0 * quadHalfHeight);
  vec2 upAxis = vec2(-aAxis.y, aAxis.x);
  vec2 screenPosition = aCenter + aAxis * localOffset.x + upAxis * localOffset.y;
  gl_Position = vec4(screenPosition / max(uResolution, vec2(1.0)) * 2.0 - 1.0, 0.0, 1.0);
  vLocal = localOffset;
  vMetrics = aMetrics;
  vAxis = aAxis;
}
`

export const LABEL_MASK_FRAGMENT = /* glsl */ `
uniform float uCell;
varying vec2 vLocal;
varying vec4 vMetrics;
varying vec2 vAxis;
void main() {
  float opacity = vMetrics.z;
  if (opacity <= 0.001) discard;
  float halfLength = vMetrics.x;
  float halfHeight = vMetrics.y;
  float bridgeScale = vMetrics.w;
  float straightHalf = max(halfLength - halfHeight, 0.0);
  vec2 capsuleOffset = vec2(max(abs(vLocal.x) - straightHalf, 0.0), vLocal.y);
  float labelDistance = length(capsuleOffset) - halfHeight;
  float clearAmount = (1.0 - smoothstep(0.0, uCell * 1.05, labelDistance)) * opacity;
  float endDistance = abs(vLocal.x) - halfLength;
  float bridgeAlong = smoothstep(-uCell * 0.2, uCell * 0.45, endDistance) * (1.0 - smoothstep(uCell * 1.2, uCell * 6.2, endDistance));
  float bridgeAcross = 1.0 - smoothstep(uCell * 0.15, uCell * 0.72, abs(vLocal.y));
  float bridgeAmount = bridgeAlong * bridgeAcross * opacity * bridgeScale;
  clearAmount = max(0.0, clearAmount - bridgeAmount);
  if (max(clearAmount, bridgeAmount) < 0.004) discard;
  float hasBridge = step(0.004, bridgeAmount);
  vec2 encodedAxis = (vAxis * 0.45 + 0.5) * hasBridge;
  gl_FragColor = vec4(clearAmount, bridgeAmount, encodedAxis.x, encodedAxis.y);
}
`

/**
 * Etiquetas das moedas renderizadas como luz dentro do leque: cada caractere é um quad instanciado
 * orientado no ângulo exato do raio, deslocado pelo mesmo sopro do cursor (uState) e iluminado pelo
 * pulso dos candles que passam por aquele ponto do raio (uCandleData), usando um atlas de dois canais
 * (núcleo nítido em R + halo óptico suave em G).
 */
export const LABEL_GLYPH_VERTEX = /* glsl */ `
uniform sampler2D uState;
uniform sampler2D uCandleData;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform float uTime;
uniform float uRayCount;
attribute vec2 aHome;
attribute vec2 aAxis;
attribute vec2 aSize;
attribute vec4 aUvRect;
attribute vec3 aInk;
attribute vec4 aPulse;
varying vec2 vUv;
varying vec3 vInk;
varying float vCoreLevel;
varying float vHaloLevel;
const float CANDLE_SLOTS = ${glslFloat(CANDLE_SLOTS)};
const float CANDLE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float CANDLE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
void main() {
  float opacity = aPulse.z;
  if (opacity <= 0.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vInk = vec3(0.0);
    vCoreLevel = 0.0;
    vHaloLevel = 0.0;
    return;
  }
  vec2 halfTexel = vec2(0.5) / max(uGrid, vec2(1.0));
  vec2 cellUv = clamp(aHome / max(uGrid * uCell, vec2(1.0)), halfTexel, vec2(1.0) - halfTexel);
  vec4 state = texture2D(uState, cellUv) * uScatterAmount;
  float scatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  // Mesmo compasso de FAN_FRAGMENT: só etiquetas ligadas a um raio (rayIndex >= 0) pulsam com candles.
  float rayIndex = aPulse.x;
  float hasRay = step(0.0, rayIndex);
  float safeRayIndex = max(rayIndex, 0.0);
  float worldDistance = aPulse.y;
  float safeRayCount = max(uRayCount, 1.0);
  float rayOffset = fract(sin(safeRayIndex * 12.9898) * 43758.5453) * CANDLE_SLOTS;
  float candlePhase = (worldDistance - uTime * CANDLE_SPEED_WORLD) / CANDLE_BLOCK_WORLD + rayOffset;
  float candleSlot = mod(floor(candlePhase), CANDLE_SLOTS);
  vec4 candle = texture2D(uCandleData, vec2((candleSlot + 0.5) / CANDLE_SLOTS, (safeRayIndex + 0.5) / safeRayCount));
  float inBlock = fract(candlePhase);
  float pulseBlock = smoothstep(0.0, 0.2, inBlock) * (1.0 - smoothstep(0.3, 0.5, inBlock)) * candle.a;
  float candleSurge = pulseBlock * (0.3 + 0.7 * candle.r) * hasRay;
  vec2 upAxis = vec2(-aAxis.y, aAxis.x);
  // Rótulos das paradas (sem raio) ficam parados: nem o sopro nem a explosão do sinal os movem.
  vec2 offset = state.xy * hasRay;
  scatter *= hasRay;
  vec2 corner = aHome + offset + aAxis * (position.x * aSize.x) + upAxis * (position.y * aSize.y);
  gl_Position = vec4(corner / max(uResolution, vec2(1.0)) * 2.0 - 1.0, 0.0, 1.0);
  vUv = aUvRect.xy + uv * aUvRect.zw;
  float highlight = aPulse.w;
  vInk = mix(aInk, vec3(1.0), clamp(scatter * 0.35 + candleSurge * 0.14, 0.0, 0.42));
  vCoreLevel = opacity * (1.1 + 0.22 * highlight + 0.18 * candleSurge + 0.32 * scatter);
  vHaloLevel = opacity * (0.44 + 0.28 * highlight + 0.34 * candleSurge + 0.3 * scatter);
}
`

export const LABEL_GLYPH_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec3 vInk;
varying float vCoreLevel;
varying float vHaloLevel;
void main() {
  vec2 glyphChannels = texture2D(uAtlas, vUv).rg;
  // O halo fica ligeiramente mais saturado que o miolo nítido, como luz dispersa no feixe.
  vec3 haloInk = mix(vInk, vInk * vInk * 1.35, 0.55);
  vec3 lit = vInk * (glyphChannels.r * vCoreLevel) + haloInk * (glyphChannels.g * vHaloLevel);
  if (max(lit.r, max(lit.g, lit.b)) < 0.008) discard;
  gl_FragColor = vec4(lit, 1.0);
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
// Só existem candles verdes e vermelhos (nunca candle branco), meio a meio e saturados para a cor não lavar na mistura aditiva.
// O feixe vem lotado: quase todo bloco (92%) é um candle, numa fila densa e sem trégua até o prisma.
vec3 getPulseInk(float pulseSeed) {
  return pulseSeed > 0.54 ? vec3(1.0, 0.16, 0.24) : vec3(0.22, 1.0, 0.36);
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
      float isPulse = step(0.08, arrivedSeed);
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
  bool isImpact = impact > beamLight;
  vLight = max(beamLight, impact);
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
  float pulse = step(0.08, pulseSeed) * smoothstep(0.0, 0.25, inPulse) * (1.0 - smoothstep(0.35, 0.65, inPulse));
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
// Mercado no leque: um texel por raio (r = brilho pela variação de 24 h, g = 1 se subiu, b = 1 sob o
// cursor, a = 1 com cotação), raios ocupando o leque entre as margens, e quanto o dado manda (0..1).
uniform sampler2D uRayData;
uniform float uRayCount;
uniform float uRayMargin;
uniform float uDataAmount;
// Candles das últimas 24 h de cada moeda (uma linha por raio, a vela mais nova na coluna 0; r = corpo,
// g = 1 se subiu, a = 1 com vela). Correm pelo raio para fora do prisma, em blocos do mesmo tamanho e
// na mesma velocidade dos pulsos do feixe.
uniform sampler2D uCandleData;
varying vec3 vWorld;
${NOISE}
${IRIDESCENCE}
const float CANDLE_SLOTS = ${glslFloat(CANDLE_SLOTS)};
const float CANDLE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float CANDLE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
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
  // Cada moeda vira um raio fino, como o feixe: o vão entre raios apaga, o raio brilha conforme a
  // variação de 24 h e por ele saem do prisma os candles da moeda, hora a hora, verdes ou vermelhos
  // como os pulsos do feixe, mais acesos quanto maior o corpo. O raio sob o cursor acende inteiro.
  float rayCoordinate = (across - uRayMargin) / (1.0 - 2.0 * uRayMargin) * (uRayCount - 1.0);
  float rayIndex = clamp(floor(rayCoordinate + 0.5), 0.0, uRayCount - 1.0);
  vec4 ray = texture2D(uRayData, vec2((rayIndex + 0.5) / uRayCount, 0.5));
  float lane = 1.0 - smoothstep(0.03, 0.2, abs(rayCoordinate - rayIndex));
  float strength = ray.r * ray.a;
  // Cada raio começa a fila num ponto próprio: os candles vizinhos não se alinham em colunas.
  float rayOffset = fract(sin(rayIndex * 12.9898) * 43758.5453) * CANDLE_SLOTS;
  float candlePhase = (distanceFromExit - uTime * CANDLE_SPEED_WORLD) / CANDLE_BLOCK_WORLD + rayOffset;
  float candleSlot = mod(floor(candlePhase), CANDLE_SLOTS);
  vec4 candle = texture2D(uCandleData, vec2((candleSlot + 0.5) / CANDLE_SLOTS, (rayIndex + 0.5) / uRayCount));
  float inBlock = fract(candlePhase);
  // O mesmo bloco dos pulsos do feixe: curto, com vão, para ler como fila de candles e não como faixa.
  float block = smoothstep(0.0, 0.2, inBlock) * (1.0 - smoothstep(0.3, 0.5, inBlock)) * candle.a;
  float candleLight = lane * block * (0.3 + 1.3 * candle.r);
  vec3 candleInk = candle.g > 0.5 ? vec3(0.22, 1.0, 0.36) : vec3(1.0, 0.16, 0.24);
  // A película do espectro fica de fundo (mais baixa entre os raios), como a luz branca do feixe por
  // baixo dos pulsos.
  float dataLight = 0.22 + lane * (0.3 + 0.8 * strength) + candleLight * 3.2 + lane * ray.b * 1.8;
  vec3 dataColor = mix(color, candleInk, clamp(candleLight * 2.0, 0.0, 1.0));
  dataColor = mix(dataColor, vec3(1.0), lane * ray.b * 0.3);
  gl_FragColor = vec4(mix(color, dataColor, uDataAmount) * light * mix(1.0, dataLight, uDataAmount), 1.0);
}
`
