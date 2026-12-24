// GLSL da cena da landing: o véu do texto, o prisma e o leque do espectro em ASCII (glifos que o
// cursor sopra) e o feixe de luz, sobre fundo preto sólido (#07080a). O relevo do fundo está em terrain-shaders.ts.
// O feixe e o leque são luz atravessando uma névoa: o brilho é modulado por ruído.
import { GLSL_GLYPH } from '../candle-fabric/shader'
import { LOADER_CROSSFADE, LOADER_FIRST_LANDING_SECONDS, LOADER_JOIN } from '../prism-loader'
import { BEAM_LENGTH, BEAM_PULSE_BLOCK, BEAM_PULSE_SPEED, CANDLE_SLOTS } from './model'
import {
  TEST_HISTORY_BARS,
  TEST_HISTORY_MAX_U,
  TEST_HISTORY_MIN_U,
  TEST_LIVE_TRAIL_MAX_U,
  TEST_TICK_WAVE_SECONDS,
} from './stage-ascii'

export const glslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

/** Ruído de valor 2D e fbm de 3 oitavas, do feixe e do leque. */
export const NOISE = /* glsl */ `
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

/**
 * Quanto um glifo fora de casa continua aceso no ponto em que caiu (0..1). As janelas dos gráficos
 * (#prisma e #teste) e as cápsulas dos rótulos são só deles: o glifo soprado pelo cursor ou
 * arremessado por um sinal se apaga ao entrar nelas e reacende ao sair. Quem está em casa não muda.
 * Pede os uniforms uCell, uResolution, uLabelMask, uRuleRect, uRulePulse, uTestRect e uTestMetrics.
 */
const LANDING_CLEAR = /* glsl */ `
float getWindowCover(vec2 point, vec4 rect, float strength) {
  if (strength < 0.001 || rect.z <= 1.0 || rect.w <= 1.0) return 0.0;
  vec2 outside = max(rect.xy - point, point - rect.xy - rect.zw) / uCell;
  return (1.0 - smoothstep(1.0, 3.0, max(outside.x, outside.y))) * smoothstep(0.0, 0.4, strength);
}
float getLandingClear(vec2 home, vec2 landing) {
  float moved = smoothstep(0.25, 1.0, length(landing - home) / uCell);
  float chartStrength = max(uRulePulse.w, uTestMetrics.z);
  if (moved <= 0.0 || chartStrength < 0.001) return 1.0;
  float labelCover = clamp(texture2D(uLabelMask, landing / uResolution).r, 0.0, 1.0) * smoothstep(0.0, 0.4, chartStrength);
  float windowCover = max(getWindowCover(landing, uRuleRect, uRulePulse.w), getWindowCover(landing, uTestRect, uTestMetrics.z));
  return 1.0 - moved * max(labelCover, windowCover);
}
`

/** Estouro de faíscas dos sinais de #prisma, comum ao cromo e ao gráfico. Pede CELL_HASH antes. */
export const LABEL_SPARK = /* glsl */ `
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
export const CELL_HASH = /* glsl */ `
float cellHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
`

/** Paleta da marca (--prism) em cosseno, comum ao leque e ao impacto de saída. */
export const IRIDESCENCE = /* glsl */ `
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
 * Bordinha do prisma: traços quebrados na última casa da silhueta, com os sorteios dos três prismas do
 * loading (getPieceCells em loader-glyphs.ts). O relevo usa a mesma conta para sumir só embaixo deles.
 * Vale para casa com metal. Pede CELL_HASH e os uniforms uPrism, uCell, uResolution e uOutline.
 */
export const PRISM_OUTLINE = /* glsl */ `
float getOutlineSeed(vec2 cellIndex) { return cellHash(cellIndex + 3.7); }
// Brilho do traço sorteado para a casa; 0 nas falhas da borda.
float getOutlineGlint(vec2 cellIndex) {
  float seed = getOutlineSeed(cellIndex);
  return seed > 0.8 ? 0.45 + (seed - 0.8) : seed > 0.25 ? 0.33 : 0.0;
}
// Menor presença do metal a esta distância (em células) nas quatro direções.
float getNearestGap(vec2 homeUv, float reach) {
  vec2 offset = reach * uCell / uResolution;
  return min(
    min(texture2D(uPrism, homeUv + vec2(offset.x, 0.0)).a, texture2D(uPrism, homeUv - vec2(offset.x, 0.0)).a),
    min(texture2D(uPrism, homeUv + vec2(0.0, offset.y)).a, texture2D(uPrism, homeUv - vec2(0.0, offset.y)).a));
}
// Quanto a casa é borda (0..1). O cromo líquido mexe a silhueta o tempo todo: o peso sobe e desce aos
// poucos e a linha passa de uma casa à vizinha sem cintilar.
float getOutlineWeight(vec2 homeUv) {
  float far = getNearestGap(homeUv, 1.25);
  if (far > 0.98) return 0.0;
  float inside = 0.5 * (texture2D(uPrism, homeUv).a + getNearestGap(homeUv, 0.3));
  return inside * (1.0 - 0.5 * (far + getNearestGap(homeUv, 0.75))) * uOutline;
}
`

/** Direção dos traços da bordinha (só o prisma desenha). Pede PRISM_OUTLINE. */
const PRISM_OUTLINE_FLOW = /* glsl */ `
vec2 getOutlineFlow(vec2 cellIndex, vec2 homeUv) {
  // Metade segue o lado; na outra metade a direção é sorteada: a borda se quebra como metal pegando luz.
  float seed = getOutlineSeed(cellIndex);
  if (fract(seed * 10.0) < 0.5) {
    float turn = floor(seed * 40.0) * 0.785398;
    return vec2(cos(turn), sin(turn));
  }
  // Para que lado está o metal, numa volta mais larga que o degrau da grade.
  vec2 inward = vec2(0.0);
  for (int index = 0; index < 8; index++) {
    float angle = float(index) * 0.785398;
    vec2 direction = vec2(cos(angle), sin(angle));
    inward += direction * step(0.5, texture2D(uPrism, homeUv + direction * 2.5 * uCell / uResolution).a);
  }
  return length(inward) > 0.001 ? normalize(vec2(-inward.y, inward.x)) : vec2(1.0, 0.0);
}
`

/**
 * Prisma em ASCII como partículas: o cromo líquido é renderizado numa textura à parte (uPrism) e
 * cada célula da grade vira um glifo com casa própria. Na parada #prisma (uRulePulse.w > 0), as células
 * dentro da janela do gráfico se apagam para RULE_CHART_FRAGMENT desenhar por cima e, a cada sinal do
 * replay (uRulePlayback), a face do prisma pisca em vermelho ou verde com uma onda saindo dele
 * (uRuleFlash, uRuleFlashOrigin), preservando a borda de cromo e o sopro do cursor (uState).
 */
export const ASCII_PARTICLE_VERTEX = /* glsl */ `
uniform sampler2D uPrism;
uniform sampler2D uState;
// Deslocamento da explosão do sinal (mesmo formato de uState), só para os glifos do prisma.
uniform sampler2D uBurstState;
uniform sampler2D uLabelMask;
uniform vec2 uGrid;
uniform vec2 uResolution;
uniform float uCell;
uniform float uScatterAmount;
uniform vec4 uRuleRect;
uniform vec4 uRuleReveal;
uniform vec4 uRulePulse;
uniform vec4 uRuleMetrics;
uniform vec4 uRulePlayback;
uniform vec4 uRuleFlash;
uniform vec4 uRuleFlashOrigin;
// Centro (xy) e meia largura/altura (zw) das cápsulas de VENDA e COMPRA, em px do buffer.
uniform vec4 uRuleSellLabel;
uniform vec4 uRuleBuyLabel;
// União dos símbolos do loading: x = segundos desde o começo (>= 100: prisma inteiro), y = altura da
// silhueta e z = quanto o centro dela fica abaixo do meio da tela, em px do buffer.
uniform vec3 uAssemble;
// Saída da luz: centro (xy) e raio (z) em px do buffer, e quanto o cromo escurece em volta dela (w).
uniform vec4 uLightClear;
// Luz do leque e o ganho dela: onde ela passa na frente do metal, o cromo também escurece.
uniform sampler2D uSpectrum;
uniform float uSpectrumGain;
// Janelas dos gráficos das paradas, onde nenhum glifo solto entra (ver LANDING_CLEAR).
uniform vec4 uTestRect;
uniform vec4 uTestMetrics;
// Quanto a bordinha está acesa (0..1): entra depois da união dos símbolos do loading.
uniform float uOutline;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vAlpha;
varying float vScatter;
varying vec3 vInk;
varying float vLevel;
${CELL_HASH}
${PRISM_OUTLINE}
${PRISM_OUTLINE_FLOW}
${LANDING_CLEAR}
${LABEL_SPARK}
const float JOIN_SPREAD = ${glslFloat(LOADER_JOIN.spread)};
const float JOIN_FADE = ${glslFloat(LOADER_JOIN.fade)};
const float JOIN_LANDING = ${glslFloat(LOADER_FIRST_LANDING_SECONDS)};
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
  // A bordinha só vence onde o reflexo é mais fraco: cromo aceso na beirada continua o mesmo.
  vAlpha = metal.a;
  float outline = getOutlineGlint(cellIndex);
  if (outline > vBrightness) {
    float outlineWeight = getOutlineWeight(homeUv);
    if (outlineWeight > 0.2) {
      vBrightness = outline;
      vFlow = getOutlineFlow(cellIndex, homeUv);
      vAlpha = outlineWeight;
    }
  }
  vEnergy = smoothstep(0.04, 0.62, vBrightness);
  // Em volta da saída da luz e sob o leque, o reflexo se desfaz na malha de pontos e o arco-íris fica
  // limpo. É um teto: onde o metal já está escuro nada muda, e não aparece um buraco redondo.
  // Vem antes da tinta, que sai da energia: a malha fica no cinza frio, sem o verde das altas luzes.
  float exitClear = (1.0 - smoothstep(0.35, 1.0, length(home - uLightClear.xy) / uLightClear.z)) * uLightClear.w;
  float spectrumOver = sqrt(clamp(getLuminance(texture2D(uSpectrum, homeUv).rgb) * uSpectrumGain, 0.0, 1.0));
  float lightClear = max(exitClear, smoothstep(0.06, 0.2, spectrumOver));
  vBrightness = mix(vBrightness, min(vBrightness, 0.2), lightClear);
  vEnergy = mix(vEnergy, min(vEnergy, 0.2), lightClear);
  vec2 stateUv = (cellIndex + 0.5) / uGrid;
  vec4 state = (texture2D(uState, stateUv) + texture2D(uBurstState, stateUv)) * uScatterAmount;
  // Quanto o glifo está fora de casa ou correndo: acende um pouco.
  vScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  // Tinta padrão do cromo líquido (frio nas sombras, puxando ao verde da marca nas altas luzes).
  vInk = mix(vec3(0.62, 0.66, 0.72), vec3(0.86, 0.97, 0.76), smoothstep(0.55, 1.0, vEnergy));
  vInk = mix(vInk, vec3(0.95, 0.96, 0.9), vScatter * 0.6);
  vLevel = (0.55 + 0.95 * vEnergy) * (1.0 + 0.45 * vScatter);
  vLevel = mix(vLevel, min(vLevel, 0.55), lightClear);

  // Abertura: em cada casa, o cromo só acende depois de o símbolo do loading pousar nela, na mesma
  // ordem (getJoinDelay e getRevealProgress): o meio primeiro, as pontas por último.
  if (uAssemble.x < 100.0) {
    // Centro do triângulo (no buffer o y cresce para cima).
    vec2 fromCenter = (home - uResolution * 0.5 + vec2(0.0, uAssemble.z)) / uAssemble.y;
    float tipReach = clamp(max(fromCenter.y, abs(fromCenter.x) * 0.8660254 - fromCenter.y * 0.5) * 1.5, 0.0, 1.0);
    float reveal = clamp((uAssemble.x - JOIN_LANDING - JOIN_SPREAD * tipReach) / JOIN_FADE, 0.0, 1.0);
    if (reveal <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    // Acende aos poucos enquanto o símbolo do loading, por cima, se apaga (getSymbolFade).
    vAlpha *= smoothstep(0.0, ${glslFloat(LOADER_CROSSFADE.sceneEnd)}, reveal);
  }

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
    float inHorizontal = smoothstep(-cellU * 8.0, cellU * 2.0, local.x) * (1.0 - smoothstep(1.0 - cellU * 2.0, 1.0 + cellU * 8.0, local.x));
    float inVertical = smoothstep(-cellV * 8.0, cellV * 2.0, local.y) * (1.0 - smoothstep(1.0 - cellV * 2.0, 1.0 + cellV * 8.0, local.y));
    float innerMask = inHorizontal * inVertical * stageStrength;
    // Segura no mesmo ritmo em que a janela se fecha aos glifos soltos (getWindowCover).
    chartHold = inHorizontal * inVertical * smoothstep(0.0, 0.4, stageStrength);

    // Na faixa em volta da janela o cromo perde o puxão ao verde das altas luzes: prata neutro,
    // para o verde ficar só com os sinais do gráfico (COMPRA, sobrevenda) e não parecer sujeira.
    vec3 neutralChromeInk = mix(vec3(0.62, 0.66, 0.72), vec3(0.88, 0.90, 0.94), smoothstep(0.55, 1.0, vEnergy));
    vInk = mix(vInk, neutralChromeInk, innerMask);

    // Apaga o cromo atrás da janela gravada (sem borda retangular dura) para o gráfico não se misturar ao metal.
    vLevel *= mix(1.0, 0.08, innerMask);
    vEnergy = mix(vEnergy, min(vEnergy, 0.28), innerMask);

    // O gráfico em si é desenhado por cima, em símbolos mais finos (RULE_CHART_FRAGMENT): aqui a
    // textura do cromo some para o fundo dele ficar limpo.
    vLevel *= 1.0 - innerMask;

    // Faíscas em volta de VENDA (vermelho) e COMPRA (verde) quando o sinal acende, em traços radiais.
    // Dentro da janela quem as desenha é o gráfico, por trás das curvas.
    float sellSpark = getLabelSpark(cellIndex, home, uRuleSellLabel, uRulePlayback.y);
    float buySpark = getLabelSpark(cellIndex, home, uRuleBuyLabel, uRulePlayback.z);
    float isOutside = max(step(local.x, 0.0) + step(1.0, local.x), step(local.y, 0.0) + step(1.0, local.y));
    float sparkAmount = max(sellSpark, buySpark) * uRuleReveal.w * min(isOutside, 1.0);
    if (sparkAmount > 0.02) {
      bool isSellSpark = sellSpark >= buySpark;
      vec4 sparkLabel = isSellSpark ? uRuleSellLabel : uRuleBuyLabel;
      vec2 sparkDirection = normalize((home - sparkLabel.xy) / sparkLabel.zw + vec2(0.0001, 0.0));
      vec3 sparkInk = isSellSpark ? vec3(1.0, 0.12, 0.2) : vec3(0.5, 1.0, 0.12);
      vInk = mix(vInk, mix(sparkInk, vec3(1.0), vScatter * 0.35), stageStrength);
      vBrightness = mix(vBrightness, 1.0, stageStrength);
      vEnergy = mix(vEnergy, 0.95, stageStrength);
      vFlow = normalize(mix(vFlow, vec2(-sparkDirection.y, sparkDirection.x), stageStrength) + vec2(0.0001, 0.0));
      vLevel = mix(vLevel, 1.6 * sparkAmount * (1.0 + 0.35 * vScatter), stageStrength);
    }

    // Flash da face a cada sinal: brilho em todo o cromo do prisma somado a uma onda em anel que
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
  float landingClear = getLandingClear(home, screen);
  vAlpha *= landingClear;
  gl_Position = landingClear < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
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
// Parada do teste (#teste): o leque reage ao gráfico desenhado por cima (TEST_CHART_FRAGMENT).
uniform sampler2D uTestData;
uniform vec4 uTestRect;
uniform vec3 uTestReveal;
uniform vec4 uTestMetrics;
uniform vec4 uTestLens;
uniform vec4 uTestLiveCandle;
uniform vec2 uTestLivePulse;
uniform vec4 uTestColorState;
uniform vec4 uTestPointer;
// Janelas dos gráficos das paradas, onde nenhum glifo solto entra (ver LANDING_CLEAR).
uniform vec4 uRuleRect;
uniform vec4 uRulePulse;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying vec3 vInk;
varying float vScatter;
varying float vLevel;
${CELL_HASH}
${LANDING_CLEAR}
${IRIDESCENCE}
const float BEAM_LENGTH_WORLD = ${glslFloat(BEAM_LENGTH)};
const float BEAM_PULSE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float BEAM_PULSE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
const float TEST_HISTORY_COUNT = ${glslFloat(TEST_HISTORY_BARS)};
const float TEST_HISTORY_LEFT_U = ${glslFloat(TEST_HISTORY_MIN_U)};
const float TEST_HISTORY_RIGHT_U = ${glslFloat(TEST_HISTORY_MAX_U)};
const float TEST_DEMO_TRAIL_MAX_U = ${glslFloat(TEST_LIVE_TRAIL_MAX_U)};
const float TEST_TICK_WAVE_SECONDS = ${glslFloat(TEST_TICK_WAVE_SECONDS)};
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
        // 0.4 = PULSE_HEAD do feixe: a saída pisca no mesmo instante em que a cabeça do candle toca a entrada.
        float arrivedIndex = floor(exitPhase) + step(0.4, blockPhase);
        float arrivedSeed = cellHash(vec2(arrivedIndex, 17.0));
        float isPulse = 1.0;
        float age = fract(0.4 - blockPhase);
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
        // O miolo tem a cor do arco-íris e só clareia no instante em que um candle entra.
        float colorMix = max(0.9 - 0.6 * fade * fade * fade, waveDominance * 0.92);
        exitInk = mix(vec3(1.0, 0.99, 0.96), mix(vec3(1.0), vividTone, 0.9), colorMix);
        exitImpact = max(exitGlow * 1.65, exitWave * 1.45) * faceMask * hasPrism * uExitImpactAmount * uIntensity;
      }
    }
  }
  float testStrength = uTestMetrics.z;
  bool inTestZone = testStrength > 0.001 && uTestRect.z > 1.0 && uTestRect.w > 1.0;
  vec2 testLocal = inTestZone ? (home - uTestRect.xy) / uTestRect.zw : vec2(-1.0);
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

  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid) * uScatterAmount;
  float rawScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);

  // Parada #teste: a luz do leque em volta da Lente do Presente — histórico frio varrido com pulsos verde/vermelho,
  // abertura óptica na fenda AGORA e leque responsivo ao mercado ao vivo e ao cursor.
  float chartHold = 0.0;
  if (inTestZone) {
    float splitU = uTestMetrics.x;
    float historyCount = max(uTestMetrics.y, TEST_HISTORY_COUNT);
    float isLive = uTestMetrics.w;
    float historyReveal = uTestReveal.x;
    float scanU = uTestLens.x;
    float openEase = uTestLens.y;
    float isScanning = uTestLens.w;
    float liveCloseV = uTestLiveCandle.y;
    float tickWaveAge = uTestLivePulse.y;
    float liveBias = uTestColorState.x;
    float tickWaveDirection = uTestColorState.y;
    float pointerMood = uTestPointer.z;
    float pointerEnergy = uTestPointer.w;
    float cellU = uCell / uTestRect.z;
    float cellV = uCell / uTestRect.w;

    // Paleta saturada calibrada para ACESFilmic + mistura aditiva (vermelho e verde puros sem lavar para rosa/branco).
    vec3 marketGreen = vec3(0.18, 0.98, 0.42);
    vec3 marketRed = vec3(1.0, 0.16, 0.24);
    vec3 livePolarityInk = mix(marketRed, marketGreen, smoothstep(-0.35, 0.35, liveBias));

    // Leitura O(1) da vela sob o scanner (só consulta a textura enquanto o feixe estiver varrendo).
    float scanLocalU = mix(TEST_HISTORY_LEFT_U, TEST_HISTORY_RIGHT_U, scanU);
    vec3 scanBarInk = livePolarityInk;
    if (isScanning > 0.5) {
      float scanBarIndex = clamp(floor(clamp(scanU, 0.0, 0.9999) * historyCount), 0.0, historyCount - 1.0);
      vec4 scanBarMetadata = texture2D(uTestData, vec2((scanBarIndex + 0.5) / historyCount, 0.75));
      scanBarInk = scanBarMetadata.g > 0.5 ? marketGreen : marketRed;
    }

    // 1. Limpeza interna do retângulo do gráfico (separada da cor do leque ao redor) e proteção ao sopro.
    float inRectX = smoothstep(-cellU * 3.5, cellU * 1.5, testLocal.x) * (1.0 - smoothstep(1.0 - cellU * 1.5, 1.0 + cellU * 3.5, testLocal.x));
    float inRectY = smoothstep(-cellV * 3.5, cellV * 1.5, testLocal.y) * (1.0 - smoothstep(1.0 - cellV * 1.5, 1.0 + cellV * 3.5, testLocal.y));
    float inRectClear = inRectX * inRectY;
    float outsideRect = 1.0 - inRectClear;
    chartHold = inRectClear * smoothstep(0.0, 0.4, testStrength);

    // 2. Cor do leque inteiro em volta: dessaturada à esquerda de AGORA; à direita, onda cromática
    // silenciosa começa em 0 quando openEase == 0 e devolve o espectro vivo em openEase == 1.
    float splitScreenX = uTestRect.x + splitU * uTestRect.z;
    float isRightFan = smoothstep(splitScreenX - uCell * 2.0, splitScreenX + uCell * 2.0, home.x);
    float rightFraction = clamp((home.x - splitScreenX) / max(1.0, uResolution.x - splitScreenX), 0.0, 1.0);
    float chromaticWave = smoothstep(rightFraction, rightFraction + 0.22, openEase * 1.22);
    float desaturationAmount = 0.88 * (1.0 - isRightFan * chromaticWave) * testStrength;
    float fanLuminance = getLuminance(vInk);
    vInk = mix(vInk, vec3(fanLuminance * 0.88, fanLuminance * 0.92, fanLuminance), desaturationAmount);

    // 2a. Reflexo vertical verde/vermelho no leque esquerdo acompanhando a vela lida pelo scanner.
    if (isScanning > 0.5 && historyReveal > 0.01 && isRightFan < 0.98) {
      float scanScreenX = uTestRect.x + scanLocalU * uTestRect.z;
      float scanColumnOffset = (home.x - scanScreenX) / (uCell * 6.5);
      float scanFanGlow = exp(-scanColumnOffset * scanColumnOffset) * (1.0 - isRightFan) * outsideRect * historyReveal * testStrength;
      vInk = mix(vInk, scanBarInk, scanFanGlow * 0.62);
      vLevel += scanFanGlow * 0.26;
      vEnergy = clamp(vEnergy + scanFanGlow * 0.22, 0.0, 1.0);
    }

    // 2b. Leve clarão na própria frente cromática enquanto a lente abre (tingido pela polaridade ao vivo).
    if (openEase > 0.001 && openEase < 0.995 && isRightFan > 0.01) {
      float frontOffset = (rightFraction - (openEase * 1.22 - 0.11)) / 0.09;
      float frontGlow = exp(-frontOffset * frontOffset) * (1.0 - openEase * 0.65) * 0.48 * isRightFan * testStrength * outsideRect;
      vInk = mix(vInk, livePolarityInk, clamp(frontGlow * 1.35, 0.0, 0.8));
      vLevel += frontGlow;
      vEnergy = clamp(vEnergy + frontGlow * 0.35, 0.0, 1.0);
    }

    // 2c. Aura cromática ambiente no leque direito: respira verde em alta e vermelho em queda em volta da câmara.
    float rightOpenMask = isRightFan * chromaticWave * outsideRect * testStrength;
    if (rightOpenMask > 0.004) {
      vec2 liveCenterPx = uTestRect.xy + vec2(0.78, 0.5) * uTestRect.zw;
      float liveDistance = length((home - liveCenterPx) / max(uTestRect.zw * vec2(0.85, 1.15), vec2(1.0)));
      float polarityBreath = 0.88 + 0.12 * sin(uTime * 2.4 - liveDistance * 2.8) * isLive;
      float ambientInfluence = (0.18 + 0.40 * exp(-liveDistance * 0.85)) * clamp(abs(liveBias), 0.0, 1.0) * polarityBreath;
      float ambientMix = clamp(ambientInfluence * rightOpenMask, 0.0, 0.62);
      vInk = mix(vInk, livePolarityInk, ambientMix);
      vLevel += ambientMix * 0.16;
    }

    // 2d. Onda óptica viajante pelo leque direito a cada negócio real da Binance (sempre na cor exata do tick).
    if (tickWaveAge >= 0.0 && tickWaveAge < TEST_TICK_WAVE_SECONDS && isRightFan > 0.1 && openEase > 0.35) {
      vec2 tickOriginPx = uTestRect.xy + vec2(TEST_DEMO_TRAIL_MAX_U, liveCloseV) * uTestRect.zw;
      float tickWaveRadius = uCell * 3.0 + tickWaveAge * max(uResolution.x * 0.3, 260.0);
      float tickWaveOffset = (length(home - tickOriginPx) - tickWaveRadius) / (uCell * 5.0);
      float tickWaveFade = exp(-tickWaveAge * 1.25) * (1.0 - smoothstep(TEST_TICK_WAVE_SECONDS - 0.5, TEST_TICK_WAVE_SECONDS, tickWaveAge));
      float tickWaveRing = exp(-tickWaveOffset * tickWaveOffset) * tickWaveFade * isRightFan * outsideRect * testStrength * openEase;
      float tickRim = exp(-tickWaveAge * 1.9) * smoothstep(0.48, 0.98, rightFraction) * isRightFan * outsideRect * testStrength * openEase;
      vec3 tickWaveInk = tickWaveDirection >= 0.0 ? marketGreen : marketRed;
      float tickColorMix = clamp(tickWaveRing * 0.92 + tickRim * 0.56, 0.0, 0.94);
      vInk = mix(vInk, tickWaveInk, tickColorMix);
      vEnergy = clamp(vEnergy + tickWaveRing * 0.52 + tickRim * 0.25, 0.0, 1.0);
      vLevel = mix(vLevel, min(vLevel + tickWaveRing * 0.62 + tickRim * 0.32, 1.32), tickColorMix);
    }

    // 2e. Interação cromática com o cursor no leque: soprar para cima/direita acende verde, para baixo/esquerda acende vermelho.
    if ((pointerEnergy > 0.005 || rawScatter > 0.015) && outsideRect > 0.01) {
      float pointerDistancePx = length(home - uTestPointer.xy);
      float pointerWake = (1.0 - smoothstep(uCell * 1.5, uCell * 22.0, pointerDistancePx)) * pointerEnergy * outsideRect * testStrength;
      float grainDirection = clamp((state.y + state.x * 0.35) / max(uCell * 2.0, 1.0), -1.0, 1.0);
      float grainMood = mix(pointerMood, grainDirection, smoothstep(0.08, 0.42, rawScatter));
      vec3 pointerInk = mix(marketRed, marketGreen, smoothstep(-0.35, 0.35, grainMood));
      float pointerColorMix = clamp(max(pointerWake * 0.84, rawScatter * outsideRect * testStrength * 0.92), 0.0, 0.94);
      vInk = mix(vInk, pointerInk, pointerColorMix);
      vEnergy = clamp(vEnergy + pointerWake * 0.38 + rawScatter * outsideRect * testStrength * 0.35, 0.0, 1.0);
      vLevel = mix(vLevel, min(vLevel + pointerWake * 0.44, 1.32), pointerColorMix);
    }

    // Limpa o miolo atrás da Lente do Presente para as velas e a curva de ticks saltarem nítidas.
    vLevel *= mix(1.0, 0.06, inRectClear * testStrength);
  }

  vScatter = rawScatter * (1.0 - chartHold);
  vec2 screen = home + state.xy * (1.0 - chartHold);
  float landingClear = getLandingClear(home, screen);
  vLevel *= landingClear;
  gl_Position = landingClear < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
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
 * Quais casas da grade o feixe acende. O feixe e o relevo do fundo usam a mesma conta: o relevo só
 * some onde há símbolo do feixe e encosta nele, sem faixa preta em volta. Pede CELL_HASH, uCell e uTime.
 */
export const BEAM_CORE = /* glsl */ `
const float BEAM_LENGTH_WORLD = ${glslFloat(BEAM_LENGTH)};
const float BEAM_PULSE_BLOCK_WORLD = ${glslFloat(BEAM_PULSE_BLOCK)};
const float BEAM_PULSE_SPEED_WORLD = ${glslFloat(BEAM_PULSE_SPEED)};
// Cabeça do candle dentro do bloco (fração voltada para o prisma): é quando ela toca a face que o candle é engolido.
const float PULSE_HEAD = 0.4;
// Pulsos: blocos em unidades do mundo correndo para o prisma em velocidade constante.
float getPulsePhase(float worldDistance) {
  return (worldDistance - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
}
float getPulseShape(float inPulse) {
  return smoothstep(0.0, 0.05, inPulse) * (1.0 - smoothstep(PULSE_HEAD - 0.05, PULSE_HEAD, inPulse));
}
// Distância 3D exata ao longo do feixe (interpolação perspectiva em 1/depth): constante na rolagem e no giro do cursor.
float getBeamWorldDistance(vec4 worldSpan, float progress) {
  float amount = clamp(progress, 0.0, 1.0);
  return mix(worldSpan.x, worldSpan.y, amount) / max(mix(worldSpan.z, worldSpan.w, amount), 0.000001);
}
// Quanto a casa se afasta da reta, em células, na coluna dela (ou na linha, se o feixe for mais de pé).
float getBeamLineOffset(vec2 fromStart, vec2 along) {
  bool isFlat = abs(along.x) >= abs(along.y);
  vec2 major = isFlat ? along : along.yx;
  vec2 homeMajor = isFlat ? fromStart : fromStart.yx;
  return (homeMajor.y - homeMajor.x * major.y / major.x) / uCell;
}
// Espinha: uma casa por coluna (ou linha), a mais próxima do eixo, como uma reta de Bresenham. Ela é
// contínua desde o começo; o halo em volta engrossa perto do prisma.
float getBeamCore(vec2 fromStart, vec2 along, float worldDistance) {
  float aside = dot(fromStart, vec2(-along.y, along.x));
  float width = uCell * mix(0.35, 1.3, clamp(worldDistance / BEAM_LENGTH_WORLD, 0.0, 1.0));
  return max(step(abs(getBeamLineOffset(fromStart, along)), 0.5), exp(-aside * aside / (width * width)));
}
// Faixa cheia no eixo; nas bordas, cada casa acende ou não pelo sorteio: a luz se desfaz em grãos.
float getBeamLit(vec2 cellIndex, float core) {
  return step(cellHash(cellIndex), core * 1.25);
}
// Começo apagado do feixe, que acende aos poucos (0..1).
float getBeamFadeIn(float progress, float worldDistance) {
  return step(0.0, progress) * smoothstep(0.0, BEAM_LENGTH_WORLD * 0.2, worldDistance);
}
// Quanto o símbolo aceso esconde o que está atrás: tudo na espinha e no candle; quase nada na beirada
// entre um candle e outro, onde o ponto mal aparece e um fundo apagado viraria uma faixa preta.
float getBeamCover(float core, float pulse) {
  return smoothstep(0.2, 0.45, core * (0.8 * core + 0.3 * pulse));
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
// Janelas dos gráficos das paradas, onde nenhum glifo solto entra (ver LANDING_CLEAR).
uniform sampler2D uLabelMask;
uniform vec4 uRuleRect;
uniform vec4 uRulePulse;
uniform vec4 uTestRect;
uniform vec4 uTestMetrics;
varying float vBrightness;
varying float vEnergy;
varying vec2 vFlow;
varying float vLight;
varying float vScatter;
varying vec3 vInk;
${CELL_HASH}
${LANDING_CLEAR}
${BEAM_CORE}
// Engolida do candle na silhueta: quantas casas antes da borda ele se comprime e o raio do lampejo.
const int SWALLOW_STEPS = 3;
const float SWALLOW_CELLS = 3.0;
const float SWALLOW_RADIUS_CELLS = 2.5;
// Só existem candles verdes e vermelhos (nunca candle branco), meio a meio e saturados para a cor não lavar na mistura aditiva.
// O feixe vem lotado: todo bloco é um candle curto (40% do bloco) seguido de um vão, num ritmo constante até o prisma.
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
  float worldDistance = getBeamWorldDistance(uWorldSpan, progress);
  bool isFlat = abs(along.x) >= abs(along.y);
  float slope = isFlat ? abs(along.y / along.x) : abs(along.x / along.y);
  float lineOffset = getBeamLineOffset(fromStart, along);
  float spine = step(abs(lineOffset), 0.5);
  // Degrau: a reta sai desta casa para a vizinha de cima ou de baixo; nas demais ela segue reta.
  bool isStair = abs(lineOffset) + slope * 0.5 > 0.5;
  float core = getBeamCore(fromStart, along, worldDistance);
  float seed = cellHash(cellIndex);
  float isLit = getBeamLit(cellIndex, core);
  float reachProgress = dot(uReach - uFrom, along) / pathLength;
  float isOverFace = uBeamOverFace * step(progress, reachProgress);
  float hasPrism = 1.0 - step(texture2D(uPrism, home / uResolution).a, 0.02);
  float isOutside = max(1.0 - hasPrism, isOverFace);
  float ends = getBeamFadeIn(progress, worldDistance) * mix(step(progress, 1.0), step(progress, reachProgress), uBeamOverFace);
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
      // A cada candle cuja cabeça toca a face, o ponto quente troca para a cor dele e pisca.
      float arrivedIndex = floor(entryPhase) + step(PULSE_HEAD, blockPhase);
      float arrivedSeed = cellHash(vec2(arrivedIndex, 17.0));
      float age = fract(PULSE_HEAD - blockPhase);
      float fade = (1.0 - age) * (1.0 - age);
      // Ponto quente: núcleo aceso que pisca quando o candle bate e esmaece até pontos, sem sorteio por casa.
      float glow = exp(-radius * radius * 5.0) * (1.0 + 0.9 * fade * fade);
      impactGlow = glow * step(0.12, glow);
      // Onda: anel no plano da face que nasce no contato e corre pela face com espessura de ~1 célula na tela.
      float waveOffset = abs(radius - (0.15 + age * 1.6)) / max(radiusGradientLength * uCell, 0.0001);
      impactWave = (1.0 - smoothstep(0.3, 0.7, waveOffset)) * fade * 1.3;
      // O vidro fica tingido pelo candle engolido; o centro só clareia no instante do choque.
      impactInk = mix(getPulseInk(arrivedSeed), vec3(1.0, 0.99, 0.96), 0.35 * fade * fade * step(impactWave, glow));
      impact = max(impactGlow * 1.9, impactWave * 1.6) * faceMask * hasPrism * uImpactAmount * uIntensity;
    }
  }
  // Engolida: com a face de entrada de costas, o candle que bate na silhueta não some calado; logo
  // para dentro do contorno, no ponto em que o feixe entra, acende um lampejo curto na cor dele.
  float backFacing = 1.0 - uBeamOverFace;
  float swallow = 0.0;
  float swallowCore = 0.0;
  vec3 swallowInk = vec3(1.0, 0.99, 0.96);
  if (hasPrism > 0.5 && backFacing > 0.001 && aside < SWALLOW_RADIUS_CELLS * uCell && progress >= 0.0 && progress <= 1.0) {
    // Volta pelo eixo do feixe até a primeira casa fora do prisma: é ali que a borda fica.
    vec2 axisPoint = uFrom + along * dot(fromStart, along);
    float inside = 0.0;
    for (int stepIndex = 1; stepIndex <= SWALLOW_STEPS; stepIndex++) {
      if (texture2D(uPrism, (axisPoint - along * uCell * float(stepIndex)) / uResolution).a <= 0.02) {
        inside = float(stepIndex);
        break;
      }
    }
    if (inside > 0.0) {
      float edgeDepth = inside - 0.5;
      // Distância 3D do feixe na borda: o lampejo sai junto com o candle que acabou de passar por ela.
      float edgeProgress = clamp(progress - edgeDepth * uCell / pathLength, 0.0, 1.0);
      float edgeDistance = mix(uWorldSpan.x, uWorldSpan.y, edgeProgress) / max(mix(uWorldSpan.z, uWorldSpan.w, edgeProgress), 0.000001);
      float edgePhase = (edgeDistance - uTime * BEAM_PULSE_SPEED_WORLD) / BEAM_PULSE_BLOCK_WORLD;
      float edgeBlockPhase = fract(edgePhase);
      float swallowedIndex = floor(edgePhase) + step(PULSE_HEAD, edgeBlockPhase);
      float swallowedSeed = cellHash(vec2(swallowedIndex, 17.0));
      float swallowAge = fract(PULSE_HEAD - edgeBlockPhase);
      // Fica um resto de brilho entre um candle e outro: a borda nunca apaga de vez.
      float swallowFade = 0.25 + 0.75 * (1.0 - swallowAge) * (1.0 - swallowAge);
      // Mancha que nasce na borda e se abre um pouco enquanto esmaece.
      float spread = edgeDepth * edgeDepth + (aside / uCell) * (aside / uCell);
      swallowCore = exp(-spread / (0.8 + 2.0 * swallowAge)) * swallowFade;
      swallowInk = getPulseInk(swallowedSeed);
      swallow = swallowCore * swallowFade * 1.6 * backFacing * uIntensity;
    }
  }
  // O eixo do feixe fica por cima do ponto quente: o candle atravessa a mancha à vista até o
  // contato, em vez de sumir na borda dela e reaparecer no meio.
  bool isBeamOnTop = beamLight > 0.04 && core > 0.5;
  bool isImpact = impact > beamLight && !isBeamOnTop;
  bool isSwallow = swallow > max(beamLight, impact);
  vLight = max(max(beamLight, impact), swallow);
  if (vLight < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float pulseSeed = cellHash(vec2(floor(getPulsePhase(worldDistance)), 17.0));
  // Compressão: nas últimas casas antes da entrada, o candle fica mais denso e aceso, como se o
  // prisma o puxasse para dentro. Com a face aberta a entrada é o contato (uReach); de costas, a silhueta.
  float reachGap = (reachProgress - progress) * pathLength;
  float reachCells = reachGap / uCell;
  float crunch = uBeamOverFace * step(-0.5, reachCells) * clamp(1.0 - (reachCells - 0.5) / SWALLOW_CELLS, 0.0, 1.0);
  if (!isImpact && !isSwallow && backFacing > 0.001 && hasPrism < 0.5) {
    float edgeCells = SWALLOW_CELLS + 1.0;
    for (int stepIndex = 1; stepIndex <= SWALLOW_STEPS; stepIndex++) {
      if (texture2D(uPrism, (home + along * uCell * float(stepIndex)) / uResolution).a > 0.02) {
        edgeCells = float(stepIndex);
        break;
      }
    }
    crunch = max(crunch, clamp(1.0 - (edgeCells - 1.0) / SWALLOW_CELLS, 0.0, 1.0) * backFacing);
  }
  float pulse = getPulseShape(fract(getPulsePhase(worldDistance)));
  vInk = getPulseInk(pulseSeed);
  vInk = mix(vec3(1.0, 0.99, 0.96), vInk, pulse);
  float flicker = 0.5 + 0.5 * sin(uTime * (2.0 + 3.0 * seed) + seed * 40.0);
  vBrightness = clamp(core * (0.7 + 0.2 * flicker) + pulse * (0.3 + 0.35 * crunch), 0.0, 1.0);
  // Borda fraca: ponto; núcleo: traço no sentido da luz; pulso: + e *.
  vEnergy = clamp(mix(smoothstep(0.25, 0.8, core) * 0.7, 0.95, max(pulse, pulse * crunch * 1.5)) + (fract(seed * 7.13) - 0.5) * 0.15, 0.0, 1.0);
  vLight *= 1.0 + 0.4 * pulse * crunch;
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
  if (isSwallow) {
    // Lampejo da engolida: + e * no centro, pontos na beirada, na cor do candle engolido.
    vInk = swallowInk;
    vBrightness = clamp(swallowCore * (0.8 + 0.2 * flicker), 0.0, 1.0);
    vEnergy = clamp(smoothstep(0.1, 0.7, swallowCore) + (fract(seed * 7.13) - 0.5) * 0.15, 0.0, 1.0);
    vFlow = along;
  }
  vec4 state = texture2D(uState, (cellIndex + 0.5) / uGrid) * uScatterAmount;
  vScatter = clamp(max(length(state.xy) / (uCell * 4.0), length(state.zw) / (uCell * 60.0)), 0.0, 1.0);
  vec2 screen = home + state.xy;
  float landingClear = getLandingClear(home, screen);
  vLight *= landingClear;
  gl_Position = landingClear < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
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
