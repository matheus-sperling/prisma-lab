// GLSL dos gráficos das paradas #prisma e #teste: uma camada própria, em símbolos mais finos que os do
// prisma e do leque. Velas, áreas e marcas usam um glifo por célula da grade fina; as curvas usam um
// traço por coluna na altura exata e no ângulo real, e por isso não saem em degraus.
import { GLSL_GLYPH } from '../candle-fabric/shader'
import { CELL_HASH, LABEL_SPARK, glslFloat } from './shaders'
import {
  RULE_BARS, RULE_DATA_SAMPLES, RULE_PLOT_MAX_U, RULE_PLOT_MIN_U, RULE_PRICE_MAX_V, RULE_PRICE_MIN_V, RULE_RSI_MAX_V, RULE_RSI_MIN_V,
  TEST_HISTORY_BARS, TEST_HISTORY_MAX_U, TEST_HISTORY_MIN_U, TEST_LIVE_CANDLE_U, TEST_LIVE_MAX_U, TEST_LIVE_MIN_U,
  TEST_LIVE_TRAIL_MAX_U, TEST_TICK_SAMPLES,
} from './stage-ascii'

/** Retângulo reto da janela do gráfico, em px do buffer. */
export const CHART_VERTEX = /* glsl */ `
uniform vec4 uChartRect;
uniform vec2 uResolution;
void main() {
  vec2 screen = uChartRect.xy + (position.xy + 0.5) * uChartRect.zw;
  gl_Position = vec4(screen / uResolution * 2.0 - 1.0, 0.0, 1.0);
}
`

/** Base comum: pintura em camadas (alfa pré-multiplicado), traços, corpo de vela e triângulo dos sinais. */
const CHART_BASE = /* glsl */ `
uniform vec4 uChartRect;
uniform vec2 uResolution;
// Lado da célula fina e px do buffer por px CSS.
uniform vec2 uChartCell;
uniform sampler2D uLabelMask;
const vec3 GREEN = vec3(0.18, 0.98, 0.42);
const vec3 RED = vec3(1.0, 0.16, 0.24);
vec4 art;
void paint(vec3 ink, float level, float coverage) {
  float opacity = clamp(coverage, 0.0, 1.0) * clamp(level, 0.0, 1.0);
  art = vec4(min(ink * max(level, 1.0), 1.0) * opacity, opacity) + art * (1.0 - opacity);
}
// Traço entre dois pontos, com a espessura em px CSS.
float segmentCoverage(vec2 point, vec2 start, vec2 end, float widthPx) {
  vec2 axis = end - start;
  float along = clamp(dot(point - start, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
  float halfWidth = widthPx * 0.5 * uChartCell.y;
  return 1.0 - smoothstep(halfWidth - 0.6, halfWidth + 0.6, length(point - start - axis * along));
}
// 1 dentro da faixa [low, high], com a borda suavizada em um px.
float bandCoverage(float value, float low, float high) {
  return smoothstep(low - 0.5, low + 0.5, value) * (1.0 - smoothstep(high - 0.5, high + 0.5, value));
}
float cellGlyph(vec2 cellPoint, float coverage, float energy, vec2 flow) {
  return glyphCoverage(cellPoint, coverage, energy, flow, 0.75 / uChartCell.x);
}
// Vela: corpo em colunas de traços verticais sobre um fundo leve e pavio fino no eixo exato.
void paintCandle(vec2 point, float centerX, float columns, vec4 heights, vec3 ink, float level) {
  float cell = uChartCell.x;
  float ratio = uChartCell.y;
  float halfWidth = columns * cell * 0.5;
  float middle = (heights.y + heights.z) * 0.5;
  float halfBody = max(abs(heights.z - heights.y) * 0.5, 0.9 * ratio);
  float across = point.x - centerX;
  float isBody = bandCoverage(across, -halfWidth, halfWidth) * bandCoverage(point.y, middle - halfBody, middle + halfBody);
  float dash = step(abs(fract(point.y / cell) - 0.5), 0.4);
  float wick = bandCoverage(across, -0.5 * ratio, 0.5 * ratio) * bandCoverage(point.y, heights.x, heights.w) * dash;
  paint(ink, level * 0.62, wick * (1.0 - isBody));
  vec2 bodyPoint = vec2(fract((across + halfWidth) / cell) - 0.5, fract(point.y / cell) - 0.5);
  paint(ink, level * 0.5, isBody);
  paint(ink, level, isBody * cellGlyph(bodyPoint, 3.2, 0.6, vec2(0.0, 1.0)));
}
// Triângulo dos sinais: direction +1 aponta para cima (compra) e -1 para baixo (venda).
float triangleCoverage(vec2 offset, float size, float direction) {
  float height = offset.y * direction / size;
  float halfWidth = (0.6 - height) * 0.62;
  float edge = 0.7 / size;
  return smoothstep(-0.6 - edge, -0.6 + edge, height) * (1.0 - smoothstep(halfWidth - edge, halfWidth + edge, abs(offset.x) / size));
}
void finish(float strength) {
  float labelClear = 1.0 - clamp(texture2D(uLabelMask, gl_FragCoord.xy / uResolution).r, 0.0, 1.0);
  art *= clamp(strength, 0.0, 1.0) * labelClear;
  if (art.a < 0.004) discard;
  gl_FragColor = art;
}
`

/** #prisma: velas, EMA(50), Bollinger e RSI(14) tocados em replay, com a venda e a compra. */
export const RULE_CHART_FRAGMENT = /* glsl */ `
uniform sampler2D uRuleData;
uniform sampler2D uRuleCandles;
uniform vec4 uRuleReveal;
uniform vec4 uRulePulse;
uniform vec4 uRuleMetrics;
uniform vec4 uRuleSignals;
uniform vec4 uRuleSellMetrics;
uniform vec4 uRulePlayback;
uniform vec4 uRuleSellLabel;
uniform vec4 uRuleBuyLabel;
${GLSL_GLYPH}
${CHART_BASE}
${CELL_HASH}
${LABEL_SPARK}
const float SAMPLES = ${glslFloat(RULE_DATA_SAMPLES)};
const float BARS = ${glslFloat(RULE_BARS)};
const float PLOT_MIN = ${glslFloat(RULE_PLOT_MIN_U)};
const float PLOT_SPAN = ${glslFloat(RULE_PLOT_MAX_U - RULE_PLOT_MIN_U)};
const float PRICE_MIN = ${glslFloat(RULE_PRICE_MIN_V)};
const float PRICE_SPAN = ${glslFloat(RULE_PRICE_MAX_V - RULE_PRICE_MIN_V)};
const float RSI_MIN = ${glslFloat(RULE_RSI_MIN_V)};
const float RSI_SPAN = ${glslFloat(RULE_RSI_MAX_V - RULE_RSI_MIN_V)};
const vec3 BUY_INK = vec3(0.66, 1.0, 0.30);
const vec3 SELL_INK = vec3(1.0, 0.26, 0.34);
const vec3 EMA_INK = vec3(0.36, 0.84, 1.0);
const vec3 BAND_INK = vec3(0.70, 0.58, 0.98);
float toPriceY(float norm) { return (PRICE_MIN + norm * PRICE_SPAN) * uChartRect.w; }
float toRsiY(float norm) { return (RSI_MIN + norm * RSI_SPAN) * uChartRect.w; }
// Alturas em px na janela: RSI, EMA, banda superior e banda inferior no instante timeU.
vec4 readHeights(float timeU) {
  float position = clamp(timeU, 0.0, 1.0) * (SAMPLES - 1.0);
  float column = floor(position);
  vec4 data = mix(
    texture2D(uRuleData, vec2((column + 0.5) / SAMPLES, 0.5)),
    texture2D(uRuleData, vec2((min(column + 1.0, SAMPLES - 1.0) + 0.5) / SAMPLES, 0.5)),
    position - column
  );
  return vec4(toRsiY(data.r), toPriceY(data.g), toPriceY(data.b), toPriceY(data.a));
}
float getSignalShown(float age) { return age < 0.0 ? 0.0 : smoothstep(0.0, 0.18, age) * uRulePlayback.w * uRuleReveal.w; }
void paintSignal(vec2 point, float plotLeft, float plotWidth, float timeU, float rsiNorm, float age, float direction, vec3 ink) {
  float shown = getSignalShown(age);
  if (shown < 0.01) return;
  float cell = uChartCell.x;
  float ratio = uChartCell.y;
  float bar = floor(timeU * (BARS - 1.0) + 0.5);
  vec4 candle = texture2D(uRuleCandles, vec2((bar + 0.5) / BARS, 0.5));
  float x = plotLeft + timeU * plotWidth;
  float lowY = toPriceY(candle.r);
  float highY = toPriceY(candle.a);
  float rsiY = toRsiY(rsiNorm);
  // O triângulo nasce grande e encolhe até o tamanho dele: é o salto do sinal.
  float pop = exp(-age / 0.18);
  float size = (7.5 + 13.0 * pop) * ratio;
  float gap = 7.5 * ratio;
  float markY = direction > 0.0 ? lowY - gap : highY + gap;
  float lineTop = direction > 0.0 ? markY - gap : lowY - 2.0 * ratio;
  float dash = step(fract(point.y / cell * 0.5), 0.5);
  float line = bandCoverage(point.x, x - 0.5 * ratio, x + 0.5 * ratio) * bandCoverage(point.y, rsiY, lineTop) * dash;
  paint(ink, 0.8 * shown, line);
  vec2 fromMark = point - vec2(x, markY);
  vec2 fromRsi = point - vec2(x, rsiY);
  float beat = 0.88 + 0.12 * sin(uRuleMetrics.w * 4.2);
  paint(ink, (0.2 * beat + 0.4 * pop) * shown, exp(-dot(fromMark, fromMark) / (90.0 * ratio * ratio * (1.0 + 4.0 * pop))));
  paint(mix(ink, vec3(1.0), 0.25 + 0.5 * pop), shown, triangleCoverage(fromMark, size, direction));
  paint(vec3(0.03), shown, 1.0 - smoothstep(3.6 * ratio - 0.6, 3.6 * ratio + 0.6, length(fromRsi)));
  paint(mix(ink, vec3(1.0), 0.3), shown, 1.0 - smoothstep(2.4 * ratio - 0.6, 2.4 * ratio + 0.6, length(fromRsi)));
}
void main() {
  art = vec4(0.0);
  float cell = uChartCell.x;
  float ratio = uChartCell.y;
  vec2 point = gl_FragCoord.xy - uChartRect.xy;
  float plotLeft = PLOT_MIN * uChartRect.z;
  float plotWidth = PLOT_SPAN * uChartRect.z;
  float pitch = plotWidth / (BARS - 1.0);
  vec2 origin = vec2(plotLeft - pitch * 0.5, 0.0);
  vec2 cellIndex = floor((point - origin) / cell);
  vec2 center = origin + (cellIndex + 0.5) * cell;
  vec2 cellPoint = (point - center) / cell;
  float timeU = (center.x - plotLeft) / plotWidth;
  float headX = plotLeft + uRulePlayback.x * plotWidth;
  float isPlaying = step(uRulePlayback.x, 0.999);
  bool isInPlot = point.x >= origin.x && point.x < origin.x + pitch * BARS;
  float reveal = step(center.x, uRuleReveal.x * uChartRect.z) * smoothstep(0.0, 0.15, uRuleReveal.x);
  // O que o cursor ainda não leu fica visível, só mais apagado.
  float seen = mix(0.55, 1.0, 1.0 - smoothstep(headX, headX + cell, center.x));

  if (isInPlot && reveal > 0.0) {
    vec4 middle = readHeights(timeU);
    vec4 left = readHeights(timeU - cell * 0.44 / plotWidth);
    vec4 right = readHeights(timeU + cell * 0.44 / plotWidth);
    float leftX = center.x - cell * 0.44;
    float rightX = center.x + cell * 0.44;
    float level = reveal * seen;

    // Bandas de Bollinger: preenchimento em pontos e bordas finas.
    float isBand = step(middle.w, center.y) * step(center.y, middle.z);
    paint(BAND_INK, 0.3 * level, isBand * cellGlyph(cellPoint, 0.12, 0.1, vec2(1.0, 0.0)));
    paint(BAND_INK, 0.62 * level, max(
      segmentCoverage(point, vec2(leftX, left.z), vec2(rightX, right.z), 0.9),
      segmentCoverage(point, vec2(leftX, left.w), vec2(rightX, right.w), 0.9)
    ));

    // Velas: as que o cursor acabou de ler acendem mais.
    float bar = clamp(floor((point.x - origin.x) / pitch), 0.0, BARS - 1.0);
    float barX = plotLeft + bar * pitch;
    vec4 candle = texture2D(uRuleCandles, vec2((bar + 0.5) / BARS, 0.5));
    vec4 heights = vec4(toPriceY(candle.r), toPriceY(candle.g), toPriceY(candle.b), toPriceY(candle.a));
    bool isUp = candle.b >= candle.g;
    float isRead = step(barX, headX);
    float freshness = isRead * isPlaying * exp(-(headX - barX) / (pitch * 1.8));
    vec3 candleInk = mix(isUp ? vec3(0.30, 0.86, 0.50) : vec3(0.95, 0.32, 0.40), vec3(1.0), 0.45 * freshness);
    paintCandle(point, barX, max(1.4, floor(pitch / cell + 0.5) - 1.0), heights, candleInk, reveal * mix(0.5, 0.95 + 0.3 * freshness, isRead));

    // EMA(50) lisa por cima das velas; onde ela ainda está abaixo da escala, some na borda da faixa.
    float emaShown = smoothstep(0.0, 14.0 * ratio, point.y - toPriceY(0.0));
    paint(EMA_INK, 0.2 * level * emaShown, segmentCoverage(point, vec2(leftX, left.y), vec2(rightX, right.y), 5.0));
    paint(EMA_INK, (1.0 + 0.2 * uRuleReveal.z) * mix(level, reveal, 0.4) * emaShown, segmentCoverage(point, vec2(leftX, left.y), vec2(rightX, right.y), 1.7));

    // RSI(14): limiares tracejados, zonas preenchidas e curva lisa.
    float overboughtY = toRsiY(uRuleSellMetrics.y);
    float oversoldY = toRsiY(uRuleMetrics.z);
    float isDash = step(mod(cellIndex.x, 2.0), 0.5);
    float overboughtLine = segmentCoverage(point, vec2(leftX, overboughtY), vec2(rightX, overboughtY), 1.0);
    float oversoldLine = segmentCoverage(point, vec2(leftX, oversoldY), vec2(rightX, oversoldY), 1.0);
    paint(vec3(0.86, 0.66, 0.70), 0.55 * reveal, overboughtLine * isDash);
    paint(vec3(0.66, 0.78, 0.68), 0.55 * reveal, oversoldLine * isDash);
    float isHigh = step(overboughtY, middle.x);
    float isLow = step(middle.x, oversoldY);
    float highFill = isHigh * bandCoverage(point.y, overboughtY, middle.x);
    float lowFill = isLow * bandCoverage(point.y, middle.x, oversoldY);
    vec3 zoneInk = isHigh > 0.5 ? SELL_INK : BUY_INK;
    paint(zoneInk, 0.28 * level * uRuleReveal.y, max(highFill, lowFill));
    paint(zoneInk, 0.8 * level * uRuleReveal.y, max(highFill, lowFill) * cellGlyph(cellPoint, 0.8, 0.6, vec2(0.0, 1.0)));
    vec3 rsiInk = mix(vec3(0.86, 0.89, 0.94), zoneInk, max(isHigh, isLow) * uRuleReveal.y);
    paint(rsiInk, level, segmentCoverage(point, vec2(leftX, left.x), vec2(rightX, right.x), 1.5));

    // Cursor do replay: linha pontilhada com um rastro curto de luz atrás.
    float behind = headX - point.x;
    float cursorLevel = isPlaying * uRulePlayback.w * step(0.99, uRuleReveal.x);
    float trail = step(0.0, behind) * exp(-behind / (pitch * 1.2));
    paint(vec3(0.60, 0.80, 1.0), 0.13 * cursorLevel * smoothstep(0.0, 0.1, uRulePlayback.x), trail);
    paint(vec3(0.74, 0.88, 1.0), 0.75 * cursorLevel, bandCoverage(point.x, headX - 0.5 * ratio, headX + 0.5 * ratio) * step(abs(cellPoint.y), 0.3));
  }

  // Faíscas de VENDA e COMPRA por trás de tudo: não apagam as curvas nem as velas.
  vec2 home = uChartRect.xy + center;
  float sellSpark = getLabelSpark(cellIndex, home, uRuleSellLabel, uRulePlayback.y) * uRuleReveal.w;
  float buySpark = getLabelSpark(cellIndex, home, uRuleBuyLabel, uRulePlayback.z) * uRuleReveal.w;
  float spark = max(sellSpark, buySpark);
  if (spark > 0.02) {
    vec4 sparkLabel = sellSpark >= buySpark ? uRuleSellLabel : uRuleBuyLabel;
    vec2 direction = normalize((home - sparkLabel.xy) / sparkLabel.zw + vec2(0.0001, 0.0));
    vec3 sparkInk = sellSpark >= buySpark ? vec3(1.0, 0.12, 0.2) : vec3(0.5, 1.0, 0.12);
    float opacity = spark * cellGlyph(cellPoint, 1.0, 0.7, direction) * (1.0 - art.a);
    art += vec4(sparkInk * opacity, opacity);
  }

  paintSignal(point, plotLeft, plotWidth, uRuleSignals.x, uRuleSellMetrics.x, uRulePlayback.y, -1.0, SELL_INK);
  paintSignal(point, plotLeft, plotWidth, uRuleSignals.z, uRuleMetrics.y, uRulePlayback.z, 1.0, BUY_INK);
  finish(uRulePulse.w);
}
`

/** #teste: histórico varrido à esquerda de AGORA e, à direita, o minuto ao vivo da Binance ampliado. */
export const TEST_CHART_FRAGMENT = /* glsl */ `
uniform sampler2D uTestData;
uniform sampler2D uTestTicks;
uniform vec3 uTestReveal;
uniform vec4 uTestMetrics;
uniform vec4 uTestLens;
uniform vec4 uTestLiveCandle;
uniform vec2 uTestLivePulse;
uniform vec4 uTestColorState;
uniform vec4 uTestTradeA;
uniform vec4 uTestTradeB;
uniform float uTime;
${GLSL_GLYPH}
${CHART_BASE}
const float BARS = ${glslFloat(TEST_HISTORY_BARS)};
const float TICKS = ${glslFloat(TEST_TICK_SAMPLES)};
const float HISTORY_MIN = ${glslFloat(TEST_HISTORY_MIN_U)};
const float HISTORY_MAX = ${glslFloat(TEST_HISTORY_MAX_U)};
const float LIVE_MIN = ${glslFloat(TEST_LIVE_MIN_U)};
const float LIVE_MAX = ${glslFloat(TEST_LIVE_MAX_U)};
const float TRAIL_MAX = ${glslFloat(TEST_LIVE_TRAIL_MAX_U)};
const float CANDLE_U = ${glslFloat(TEST_LIVE_CANDLE_U)};
// Altura do negócio na curva ao vivo, em px na janela (trailU: 0 = mais antigo, 1 = agora).
float readTickY(float trailU) {
  float position = clamp(trailU, 0.0, 1.0) * (TICKS - 1.0);
  float column = floor(position);
  return mix(
    texture2D(uTestTicks, vec2((column + 0.5) / TICKS, 0.5)).r,
    texture2D(uTestTicks, vec2((min(column + 1.0, TICKS - 1.0) + 0.5) / TICKS, 0.5)).r,
    position - column
  ) * uChartRect.w;
}
// Operação do backtest: traço neutro da compra à venda, sem dizer se ganhou ou perdeu.
void paintTrade(vec2 point, vec4 trade, float scanX, float level) {
  if (trade.z <= 0.0) return;
  vec2 buy = trade.xy * uChartRect.zw;
  vec2 sell = trade.zw * uChartRect.zw;
  float dash = step(fract((point.x - buy.x) / (uChartCell.x * 1.5)), 0.6);
  paint(vec3(0.84, 0.90, 1.0), 0.75 * level, segmentCoverage(point, buy, sell, 1.1) * dash * step(point.x, scanX));
}
void main() {
  art = vec4(0.0);
  float cell = uChartCell.x;
  float ratio = uChartCell.y;
  vec2 size = uChartRect.zw;
  vec2 point = gl_FragCoord.xy - uChartRect.xy;
  float historyLeft = HISTORY_MIN * size.x;
  float historyRight = HISTORY_MAX * size.x;
  float pitch = (historyRight - historyLeft) / BARS;
  vec2 origin = vec2(historyLeft, 0.0);
  vec2 cellIndex = floor((point - origin) / cell);
  vec2 center = origin + (cellIndex + 0.5) * cell;
  vec2 cellPoint = (point - center) / cell;
  float openEase = uTestLens.y;
  float isScanning = uTestLens.w;
  float scanX = mix(historyLeft, historyRight, uTestLens.x);
  float splitX = uTestMetrics.x * size.x;
  float lastCloseY = uTestLens.z * size.y;
  float demoGate = uTestReveal.z * openEase;
  vec3 liveInk = mix(RED, GREEN, smoothstep(-0.35, 0.35, uTestColorState.x));
  float tickFlash = abs(uTestLivePulse.x);

  // Grade: pontos discretos em quatro alturas, dos dois lados de AGORA.
  bool isHistory = point.x >= historyLeft && point.x < historyRight;
  bool isLiveArea = point.x >= LIVE_MIN * size.x && point.x <= LIVE_MAX * size.x;
  float gridRow = floor(size.y * 0.18 / cell);
  if ((isHistory || isLiveArea) && point.y > size.y * 0.14 && point.y < size.y * 0.88) {
    float isGrid = step(mod(cellIndex.y, gridRow), 0.5) * step(mod(cellIndex.x, 3.0), 0.5);
    paint(vec3(0.56, 0.62, 0.72), 0.55 * (isHistory ? uTestReveal.x : demoGate), isGrid * cellGlyph(cellPoint, 0.25, 0.1, vec2(1.0, 0.0)));
  }

  // BACKTEST: velas fechadas, as operações da regra e o feixe que as lê.
  if (isHistory && uTestReveal.x > 0.01) {
    float bar = clamp(floor((point.x - historyLeft) / pitch), 0.0, BARS - 1.0);
    float barX = historyLeft + (bar + 0.5) * pitch;
    vec4 geometry = texture2D(uTestData, vec2((bar + 0.5) / BARS, 0.25)) * size.y;
    vec4 metadata = texture2D(uTestData, vec2((bar + 0.5) / BARS, 0.75));
    float hasOpened = step(0.001, openEase);
    float isRead = max(hasOpened, step(barX, scanX));
    float freshness = isScanning * step(barX, scanX) * exp(-(scanX - barX) / (pitch * 1.6));
    vec3 coolInk = metadata.g > 0.5 ? vec3(0.28, 0.80, 0.48) : vec3(0.90, 0.32, 0.40);
    vec3 candleInk = mix(coolInk, metadata.g > 0.5 ? GREEN : RED, freshness);
    float level = uTestReveal.x * mix(0.32, 0.88 + 0.4 * freshness, isRead);
    paintCandle(point, barX, max(1.0, floor(pitch / cell + 0.5) - 1.0), vec4(geometry.b, geometry.r, geometry.g, geometry.a), candleInk, level);

    float readX = mix(scanX, historyRight, hasOpened);
    paintTrade(point, uTestTradeA, readX, uTestReveal.x);
    paintTrade(point, uTestTradeB, readX, uTestReveal.x);
    if (metadata.a > 0.25 && isRead > 0.5) {
      bool isBuy = metadata.a < 0.75;
      float markY = isBuy ? geometry.b - 8.0 * ratio : geometry.a + 8.0 * ratio;
      float markSize = (6.5 + 5.0 * freshness) * ratio;
      paint(mix(isBuy ? GREEN : RED, vec3(1.0), 0.2), uTestReveal.x, triangleCoverage(point - vec2(barX, markY), markSize, isBuy ? 1.0 : -1.0));
    }

    if (isScanning > 0.5 && point.y > size.y * 0.1 && point.y < size.y * 0.9) {
      float behind = scanX - point.x;
      paint(vec3(0.70, 0.86, 1.0), 0.16 * uTestReveal.x, step(0.0, behind) * exp(-behind / (pitch * 1.3)));
      paint(vec3(0.90, 0.96, 1.0), uTestReveal.x, bandCoverage(point.x, scanX - 0.6 * ratio, scanX + 0.6 * ratio));
    }
  }

  // AGORA: a fenda, o ponto do último fechamento e as hastes discretas que abrem a lente.
  if (point.y > size.y * 0.09 && point.y < size.y * 0.92) {
    float slit = bandCoverage(point.x, splitX - 0.6 * ratio, splitX + 0.6 * ratio) * step(abs(cellPoint.y), 0.32);
    paint(mix(vec3(0.92, 0.95, 1.0), liveInk, openEase * 0.3), uTestReveal.y * mix(0.45, 0.95, openEase), slit);
  }
  float liveLeft = LIVE_MIN * size.x;
  float topY = mix(lastCloseY, size.y * 0.88, openEase);
  float bottomY = mix(lastCloseY, size.y * 0.12, openEase);
  if (demoGate > 0.01) {
    vec2 node = vec2(splitX, lastCloseY);
    float rays = max(segmentCoverage(point, node, vec2(liveLeft, topY), 0.8), segmentCoverage(point, node, vec2(liveLeft, bottomY), 0.8));
    paint(liveInk, 0.4 * demoGate, rays * step(fract(point.x / cell), 0.6));
    paint(mix(liveInk, vec3(1.0), 0.3), demoGate, 1.0 - smoothstep(2.6 * ratio - 0.6, 2.6 * ratio + 0.6, length(point - node)));
  }

  // DEMO: curva dos negócios, área até a abertura do minuto e a vela em formação.
  if (demoGate > 0.01 && isLiveArea && point.y >= bottomY && point.y <= topY) {
    float trailLeft = liveLeft;
    float trailWidth = (TRAIL_MAX - LIVE_MIN) * size.x;
    float openY = uTestLiveCandle.x * size.y;
    float closeY = uTestLiveCandle.y * size.y;
    vec3 tickInk = uTestLivePulse.x > 0.12 ? GREEN : (uTestLivePulse.x < -0.12 ? RED : (uTestColorState.z >= 0.0 ? GREEN : RED));
    float trailU = (center.x - trailLeft) / trailWidth;
    if (trailU >= 0.0 && trailU <= 1.0) {
      float halfStep = 0.44 * cell / trailWidth;
      float tickY = readTickY(trailU);
      vec2 start = vec2(center.x - 0.44 * cell, readTickY(trailU - halfStep));
      vec2 end = vec2(center.x + 0.44 * cell, readTickY(trailU + halfStep));
      vec3 sideInk = tickY >= openY ? GREEN : RED;
      float fill = bandCoverage(point.y, min(openY, tickY), max(openY, tickY));
      // A área acende perto da curva e perto de agora, e some em direção à abertura do minuto.
      float nearCurve = 1.0 - clamp(abs(point.y - tickY) / max(abs(tickY - openY), 1.0), 0.0, 1.0);
      float fillLevel = (0.3 + 0.7 * nearCurve) * (0.4 + 0.6 * trailU) * demoGate;
      paint(sideInk, 0.2 * fillLevel, fill);
      paint(sideInk, 0.75 * fillLevel, fill * cellGlyph(cellPoint, 0.6, 0.6, vec2(0.0, 1.0)));
      paint(sideInk, 0.22 * demoGate, segmentCoverage(point, start, end, 5.0));
      paint(mix(sideInk, vec3(1.0), 0.25), (0.6 + 0.6 * trailU) * demoGate, segmentCoverage(point, start, end, 1.8));
    }
    // Abertura do minuto (a base da área) e a linha do preço atual até a vela.
    paint(vec3(0.70, 0.76, 0.86), 0.5 * demoGate, segmentCoverage(point, vec2(center.x - 0.3 * cell, openY), vec2(center.x + 0.3 * cell, openY), 0.9) * step(mod(cellIndex.x, 2.0), 0.5));
    float headX = TRAIL_MAX * size.x;
    float priceLine = bandCoverage(point.y, closeY - 0.5 * ratio, closeY + 0.5 * ratio) * step(headX, point.x) * step(abs(cellPoint.x), 0.3);
    paint(tickInk, (0.6 + 0.4 * tickFlash) * demoGate, priceLine);

    vec3 candleInk = uTestColorState.z >= 0.0 ? GREEN : RED;
    float candleX = CANDLE_U * size.x;
    vec4 heights = vec4(uTestLiveCandle.z, uTestLiveCandle.x, uTestLiveCandle.y, uTestLiveCandle.w) * size.y;
    paintCandle(point, candleX, 3.0, heights, candleInk, (0.95 + 0.3 * tickFlash) * demoGate);

    float headDistance = length(point - vec2(headX, closeY));
    float beat = 0.5 + 0.5 * sin(uTime * 5.0) * uTestMetrics.w;
    paint(tickInk, (0.28 + 0.14 * beat + 0.3 * tickFlash) * demoGate, exp(-headDistance * headDistance / (42.0 * ratio * ratio)));
    paint(mix(tickInk, vec3(1.0), 0.55), demoGate, 1.0 - smoothstep(2.5 * ratio - 0.6, 2.5 * ratio + 0.6, headDistance));
  }
  finish(uTestMetrics.z);
}
`
