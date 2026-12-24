import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHART_VERTEX, RULE_CHART_FRAGMENT, TEST_CHART_FRAGMENT } from '../app/utils/prism-scene/chart-shaders'
import { TERRAIN_FIELD_FRAGMENT, TERRAIN_GLYPH_FRAGMENT } from '../app/utils/prism-scene/terrain-shaders'
import * as prismShaders from '../app/utils/prism-scene/shaders'
import {
  ASCII_PARTICLE_FRAGMENT, ASCII_PARTICLE_VERTEX, BACKDROP_VERTEX, BEAM_CELL_FRAGMENT, BEAM_CELL_VERTEX, FAN_FRAGMENT,
  LABEL_GLYPH_FRAGMENT, LABEL_GLYPH_VERTEX, LABEL_MASK_FRAGMENT, LABEL_MASK_VERTEX, SCATTER_SIMULATION_FRAGMENT,
  SPECTRUM_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, VEIL_FRAGMENT,
} from '../app/utils/prism-scene/shaders'

// Palavras reservadas do GLSL ES (1.00 e 3.00) que não são tipos em uso: como nome de variável,
// o shader não compila e o fundo da landing some.
const RESERVED_WORDS = [
  'attribute', 'varying', 'sample', 'filter', 'input', 'output', 'common', 'partition', 'active', 'class',
  'union', 'enum', 'typedef', 'template', 'this', 'goto', 'inline', 'public', 'static', 'extern',
  'external', 'interface', 'long', 'short', 'double', 'half', 'fixed', 'unsigned', 'cast', 'namespace', 'using',
]

function getDeclaredNames(source: string) {
  return [...source.matchAll(/\b(?:float|int|bool|vec[234]|mat[234])\s+([A-Za-z_]\w*)/g)].map(match => match[1]!)
}

describe('fundo da landing', () => {
  it('não usa shader de névoa nem halo escuro sobre o preto sólido (evita anéis em 8 bits)', () => {
    expect('FOG_BACKDROP_FRAGMENT' in prismShaders).toBe(false)
    const fallbackSource = readFileSync(resolve(import.meta.dirname, '../app/components/PrismFallback.vue'), 'utf8')
    expect(fallbackSource).not.toMatch(/radial-gradient/)
  })

  it('fica em GLSL 1, como o ShaderMaterial do three espera: sem versão nem saída própria', () => {
    for (const source of [BACKDROP_VERTEX, VEIL_FRAGMENT, BEAM_CELL_VERTEX, BEAM_CELL_FRAGMENT, FAN_FRAGMENT, ASCII_PARTICLE_VERTEX, ASCII_PARTICLE_FRAGMENT, SCATTER_SIMULATION_FRAGMENT, SPECTRUM_PARTICLE_VERTEX, SPECTRUM_PARTICLE_FRAGMENT, LABEL_GLYPH_VERTEX, LABEL_GLYPH_FRAGMENT, LABEL_MASK_VERTEX, LABEL_MASK_FRAGMENT, CHART_VERTEX, RULE_CHART_FRAGMENT, TEST_CHART_FRAGMENT, TERRAIN_FIELD_FRAGMENT, TERRAIN_GLYPH_FRAGMENT]) {
      expect(source).not.toMatch(/#version|\bout\s+vec4|fwidth/)
    }
  })
})

describe('véu do lado do texto, dentro da cena', () => {
  it('escurece sem pontilhado nem grão, usando o preto exato da página (#07080a) sem pré-multiplicar', () => {
    expect(getUniforms(VEIL_FRAGMENT)).toEqual(expect.arrayContaining(['uIsNarrow', 'uAmount', 'uFocus', 'uFocusStrength', 'uFocusAspect']))
    expect(getDeclaredNames(VEIL_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    expect(VEIL_FRAGMENT).toContain('vec3(7.0, 8.0, 10.0) / 255.0')
    expect(VEIL_FRAGMENT).toContain('gl_FragColor = vec4(vec3(7.0, 8.0, 10.0) / 255.0, opacity);')
    expect(VEIL_FRAGMENT).not.toMatch(/getDither|grain/)
    expect(VEIL_FRAGMENT).not.toMatch(/#version|\bout\s+vec4|fwidth/)
  })
})

function getUniforms(source: string) {
  return [...source.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
}

describe('prisma em ASCII que o cursor sopra', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(ASCII_PARTICLE_VERTEX)).toEqual(expect.arrayContaining([
      'uPrism', 'uState', 'uGrid', 'uResolution', 'uCell', 'uScatterAmount',
      'uLabelMask', 'uRuleRect', 'uRuleReveal', 'uRulePulse', 'uRuleMetrics',
    ]))
    expect(getUniforms(ASCII_PARTICLE_FRAGMENT)).toEqual(expect.arrayContaining(['uCell', 'uHighlight']))
    expect(ASCII_PARTICLE_VERTEX).toContain('varying vec3 vInk')
    expect(ASCII_PARTICLE_FRAGMENT).toContain('varying vec3 vInk')
    expect(ASCII_PARTICLE_VERTEX).toContain('varying float vLevel')
    expect(ASCII_PARTICLE_FRAGMENT).toContain('varying float vLevel')
    expect(getUniforms(SCATTER_SIMULATION_FRAGMENT)).toEqual(expect.arrayContaining([
      'uState', 'uGrid', 'uCell', 'uPointer', 'uPointerVelocity', 'uRadius', 'uStrength', 'uReturnRate', 'uDelta', 'uTime',
    ]))
    for (const source of [ASCII_PARTICLE_VERTEX, ASCII_PARTICLE_FRAGMENT, SCATTER_SIMULATION_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
  })

  it('escurece o cromo em volta da saída da luz antes de gravar o gráfico, que fica intacto', () => {
    expect(getUniforms(ASCII_PARTICLE_VERTEX)).toEqual(expect.arrayContaining(['uLightClear', 'uSpectrum', 'uSpectrumGain']))
    const clearIndex = ASCII_PARTICLE_VERTEX.indexOf('float lightClear =')
    // A tinta sai da energia já limitada: escolhida antes, a malha escura ficava com o verde do reflexo.
    expect(clearIndex).toBeGreaterThan(0)
    expect(ASCII_PARTICLE_VERTEX.indexOf('min(vEnergy, 0.2), lightClear)')).toBeLessThan(ASCII_PARTICLE_VERTEX.indexOf('vInk = mix(vec3(0.62, 0.66, 0.72)'))
    expect(clearIndex).toBeLessThan(ASCII_PARTICLE_VERTEX.indexOf('float stageStrength ='))
    // Abaixo de 0.42 o glifo é ponto (glyphCoverage): nenhum + × * do metal sobra na saída.
    const energyLimit = Number(ASCII_PARTICLE_VERTEX.match(/vEnergy = mix\(vEnergy, min\(vEnergy, ([\d.]+)\), lightClear\)/)?.[1])
    expect(energyLimit).toBeLessThan(0.42)
    // Só limita o reflexo: a malha escura não muda, para não abrir um buraco redondo no metal.
    expect(ASCII_PARTICLE_VERTEX).toMatch(/vBrightness = mix\(vBrightness, min\(vBrightness, [\d.]+\), lightClear\)/)
    expect(ASCII_PARTICLE_VERTEX).toMatch(/vLevel = mix\(vLevel, min\(vLevel, [\d.]+\), lightClear\)/)
  })

  it('o reflexo também não cobre o arco-íris onde ele passa na frente do metal', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('texture2D(uSpectrum, homeUv)')
    expect(ASCII_PARTICLE_VERTEX).toMatch(/float lightClear = max\(/)
  })

  it('usa os glifos do tecido do login, sem cópia', () => {
    expect(ASCII_PARTICLE_FRAGMENT).toContain('float glyphCoverage(')
  })

  it('não redeclara os atributos que o three já declara no vertex', () => {
    expect(ASCII_PARTICLE_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)|vec2\s+uv/)
  })

  it('desenha cada glifo como ponto do tamanho da célula, deslocado pelo sopro', () => {
    expect(ASCII_PARTICLE_VERTEX).toContain('gl_PointSize = uCell')
    expect(ASCII_PARTICLE_FRAGMENT).toContain('gl_PointCoord')
  })
})

describe('gráficos das paradas, que nenhum glifo solto cobre', () => {
  it.each([
    ['prisma', ASCII_PARTICLE_VERTEX, 'vAlpha'],
    ['leque', SPECTRUM_PARTICLE_VERTEX, 'vLevel'],
    ['feixe', BEAM_CELL_VERTEX, 'vLight'],
  ])('o glifo do %s se apaga onde cai sobre um gráfico ou rótulo, e não só onde mora', (_layer, source, light) => {
    expect(getUniforms(source)).toEqual(expect.arrayContaining(['uLabelMask', 'uRuleRect', 'uRulePulse', 'uTestRect', 'uTestMetrics']))
    const screenIndex = source.indexOf('vec2 screen = home')
    const clearIndex = source.indexOf(`${light} *= landingClear;`)
    expect(screenIndex).toBeGreaterThan(0)
    expect(source.indexOf('float landingClear = getLandingClear(home, screen);')).toBeGreaterThan(screenIndex)
    expect(clearIndex).toBeGreaterThan(screenIndex)
    expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })
})

describe('glifos do próprio gráfico', () => {
  it.each([
    ['#prisma', ASCII_PARTICLE_VERTEX, 'chartHold = inHorizontal * inVertical * smoothstep(0.0, 0.4, stageStrength);'],
    ['#teste', SPECTRUM_PARTICLE_VERTEX, 'chartHold = inRectClear * smoothstep(0.0, 0.4, testStrength);'],
  ])('os de %s param assim que a janela fecha, para não se apagarem como intrusos', (_stop, source, hold) => {
    expect(source).toContain(hold)
  })
})

describe('faíscas de COMPRA e VENDA', () => {
  it('ficam por trás das curvas dentro do gráfico, e o cromo só as desenha fora dele', () => {
    expect(RULE_CHART_FRAGMENT).toMatch(/float opacity = spark \* .* \* \(1\.0 - art\.a\);/)
    expect(ASCII_PARTICLE_VERTEX).toContain('* min(isOutside, 1.0);')
    for (const source of [RULE_CHART_FRAGMENT, ASCII_PARTICLE_VERTEX]) expect(source).toContain('float getLabelSpark(')
  })
})

describe('gráficos em símbolos finos', () => {
  it('declaram os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(CHART_VERTEX)).toEqual(['uChartRect', 'uResolution'])
    const shared = ['uChartRect', 'uResolution', 'uChartCell', 'uLabelMask']
    expect(getUniforms(RULE_CHART_FRAGMENT)).toEqual(expect.arrayContaining([
      ...shared, 'uRuleData', 'uRuleCandles', 'uRuleReveal', 'uRulePulse', 'uRuleMetrics', 'uRuleSignals', 'uRuleSellMetrics', 'uRulePlayback',
    ]))
    expect(getUniforms(TEST_CHART_FRAGMENT)).toEqual(expect.arrayContaining([
      ...shared, 'uTestData', 'uTestTicks', 'uTestReveal', 'uTestMetrics', 'uTestLens', 'uTestLiveCandle', 'uTestLivePulse', 'uTestColorState', 'uTestTradeA', 'uTestTradeB',
    ]))
    for (const source of [CHART_VERTEX, RULE_CHART_FRAGMENT, TEST_CHART_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
  })

  it('usam os mesmos glifos da página, abrem espaço para os rótulos e não têm laço por vela ou negócio', () => {
    for (const source of [RULE_CHART_FRAGMENT, TEST_CHART_FRAGMENT]) {
      expect(source).toContain('float glyphCoverage(')
      expect(source).toContain('texture2D(uLabelMask, gl_FragCoord.xy / uResolution).r')
      expect(source).not.toMatch(/for\s*\(/)
    }
  })

  it('não são mais desenhados na grade grossa do prisma e do leque', () => {
    expect(getUniforms(ASCII_PARTICLE_VERTEX)).not.toContain('uRuleData')
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).not.toContain('uTestTicks')
  })
})

describe('leque do espectro em ASCII colorido', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).toEqual(expect.arrayContaining([
      'uSpectrum', 'uPrism', 'uState', 'uGrid', 'uResolution', 'uCell', 'uScatterAmount', 'uGain',
      'uTime', 'uIntensity', 'uExitImpactAmount', 'uExitClipToFace', 'uExitHalfExtent', 'uExitFaceVOffset',
      'uExitImpactWorldRadius', 'uExitDirection', 'uLabelMask',
      'uTestData', 'uTestRect', 'uTestReveal', 'uTestMetrics', 'uTestLens', 'uTestLiveCandle', 'uTestLivePulse',
      'uTestColorState', 'uTestPointer',
    ]))
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).not.toContain('uTestOrderA')
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).not.toContain('uTestOrderB')
    expect(getUniforms(SPECTRUM_PARTICLE_VERTEX)).not.toContain('uBurstState')
    expect(getUniforms(SPECTRUM_PARTICLE_FRAGMENT)).toEqual(expect.arrayContaining(['uCell']))
    for (const source of [SPECTRUM_PARTICLE_VERTEX, SPECTRUM_PARTICLE_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(SPECTRUM_PARTICLE_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)|vec2\s+uv/)
  })

  it('usa os mesmos glifos e o mesmo tamanho de célula do prisma', () => {
    expect(SPECTRUM_PARTICLE_FRAGMENT).toContain('float glyphCoverage(')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('gl_PointSize = uCell')
  })

  it('projeta o impacto de saída em 3D na face direita visível, piscando só com candles reais em cores iridescentes', () => {
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uExitClipToFace')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uExitFaceVOffset')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('hasPrism')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('BEAM_LENGTH_WORLD')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('EXIT_TRANSIT_LENGTH_WORLD')
    // Todo bloco do feixe é candle: a saída pisca quando a cabeça dele (0.4) toca a entrada.
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('step(0.4, blockPhase)')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('step(0.45,')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('flicker')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('iridescence(')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('exitLevel > spectrumLevel')
    // O miolo do ponto quente tem a cor do arco-íris; só clareia no instante em que um candle entra.
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('float colorMix = max(0.9 - 0.6 * fade * fade * fade, waveDominance * 0.92);')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('exitImpact > spectrumLight')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('varying float vLevel')
    expect(SPECTRUM_PARTICLE_FRAGMENT).toContain('varying float vLevel')
  })

  it('lê a máscara O(1) das etiquetas em uma textura única em vez de iterar cápsulas por partícula', () => {
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uLabelMask')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('labelClear')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('labelBridge')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('uLabelRects')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toContain('uLabelMetrics')
    // Lente do Presente em O(1): sem laço por vela ou tick, onda cromática zerada em openEase = 0.
    expect(SPECTRUM_PARTICLE_VERTEX).not.toMatch(/for\s*\([^)]*(?:slot|tick|bar|candle)/i)
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uTestLens')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uTestLiveCandle')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uTestLivePulse')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uTestColorState')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('uTestPointer')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('chartHold')
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('smoothstep(rightFraction, rightFraction + 0.22, openEase * 1.22)')
    // Interação cromática vermelho/verde em O(1): o leque reage a ticks e cursor sem explosão de partículas; sem ordens ilustrativas desligadas do mercado.
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('tickWaveRing')
    expect(SPECTRUM_PARTICLE_VERTEX).not.toMatch(/order(Wave|Fade|Ink|Inner)/)
    expect(SPECTRUM_PARTICLE_VERTEX).toContain('pointerWake')
  })
})

describe('máscara O(1) das 40 cápsulas no feixe', () => {
  it('declara os uniforms e atributos instanciados sem palavras reservadas nem redeclaração', () => {
    expect(getUniforms(LABEL_MASK_VERTEX)).toEqual(expect.arrayContaining(['uResolution', 'uCell']))
    expect(getUniforms(LABEL_MASK_FRAGMENT)).toEqual(expect.arrayContaining(['uCell']))
    for (const attributeName of ['aCenter', 'aAxis', 'aMetrics']) {
      expect(LABEL_MASK_VERTEX).toMatch(new RegExp(`attribute\\s+vec[234]\\s+${attributeName}\\b`))
    }
    for (const source of [LABEL_MASK_VERTEX, LABEL_MASK_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(LABEL_MASK_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)\b/)
    expect(LABEL_MASK_FRAGMENT).toContain('clearAmount')
    expect(LABEL_MASK_FRAGMENT).toContain('bridgeAmount')
  })
})

describe('etiquetas das moedas integradas ao feixe em WebGL', () => {
  it('declara os uniforms e atributos instanciados sem palavras reservadas nem redeclaração', () => {
    expect(getUniforms(LABEL_GLYPH_VERTEX)).toEqual(expect.arrayContaining([
      'uState', 'uCandleData', 'uGrid', 'uResolution', 'uCell', 'uScatterAmount', 'uTime', 'uRayCount',
    ]))
    expect(getUniforms(LABEL_GLYPH_FRAGMENT)).toEqual(expect.arrayContaining(['uAtlas']))
    for (const attributeName of ['aHome', 'aAxis', 'aSize', 'aUvRect', 'aInk', 'aPulse']) {
      expect(LABEL_GLYPH_VERTEX).toMatch(new RegExp(`attribute\\s+vec[234]\\s+${attributeName}\\b`))
    }
    for (const source of [LABEL_GLYPH_VERTEX, LABEL_GLYPH_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(LABEL_GLYPH_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)\b/)
  })

  it('compartilha o sopro do cursor, sincroniza o brilho com os candles e combina núcleo e halo do atlas', () => {
    expect(LABEL_GLYPH_VERTEX).toContain('texture2D(uState')
    expect(LABEL_GLYPH_VERTEX).toContain('uGrid * uCell')
    expect(LABEL_GLYPH_VERTEX).toContain('texture2D(uCandleData')
    expect(LABEL_GLYPH_VERTEX).toContain('CANDLE_SLOTS')
    expect(LABEL_GLYPH_VERTEX).toContain('step(0.0, rayIndex)')
    expect(LABEL_GLYPH_FRAGMENT).toContain('texture2D(uAtlas')
    expect(LABEL_GLYPH_FRAGMENT).toContain('.rg')
  })
})

describe('glifo empurrado', () => {
  it('continua o mesmo caractere: o fragmento não troca a forma pelo deslocamento', () => {
    for (const source of [ASCII_PARTICLE_FRAGMENT, SPECTRUM_PARTICLE_FRAGMENT]) {
      expect(source).toContain('glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow')
    }
  })
})

describe('feixe inteiro em ASCII, na grade do prisma', () => {
  it('não há mais feixe liso nem pontos de luz soltos', () => {
    expect('BEAM_FRAGMENT' in prismShaders).toBe(false)
    expect('BEAM_GLYPH_VERTEX' in prismShaders).toBe(false)
  })

  it('acende células da grade do prisma, do mesmo tamanho, do começo do feixe à face', () => {
    expect(getUniforms(BEAM_CELL_VERTEX)).toEqual(expect.arrayContaining([
      'uFrom', 'uTo', 'uReach', 'uWorldSpan', 'uBeamOverFace', 'uImpactAmount',
      'uClipToFace', 'uEntryHalfExtent', 'uImpactWorldRadius',
      'uPrism', 'uGrid', 'uState', 'uCell', 'uResolution', 'uScatterAmount', 'uIntensity', 'uTime',
    ]))
    expect(BEAM_CELL_VERTEX).toContain('gl_PointSize = uCell')
    expect(BEAM_CELL_VERTEX).toContain('(cellIndex + 0.5) * uCell')
    expect(BEAM_CELL_FRAGMENT).toContain('glyphCoverage(cellPoint, vBrightness, vEnergy, vFlow')
    for (const source of [BEAM_CELL_VERTEX, BEAM_CELL_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(BEAM_CELL_VERTEX).not.toMatch(/attribute\s+vec[234]\s+(position|uv)|vec2\s+uv/)
  })

  it('ancora os pulsos na distância 3D do feixe, sem depender do comprimento na tela', () => {
    expect(BEAM_CELL_VERTEX).toContain('uWorldSpan')
    expect(BEAM_CELL_VERTEX).toContain('BEAM_LENGTH_WORLD')
    expect(BEAM_CELL_VERTEX).not.toContain('uHitDistance')
    expect(BEAM_CELL_VERTEX).not.toContain('pathLength / uCell')
  })

  it('projeta o impacto só sobre a face de entrada visível, centrado nela e sem puxar para a silhueta esquerda', () => {
    expect(BEAM_CELL_VERTEX).toContain('uClipToFace')
    expect(BEAM_CELL_VERTEX).toContain('uImpactAmount')
    expect(BEAM_CELL_VERTEX).toContain('clipCoordinate')
    expect(BEAM_CELL_VERTEX).not.toContain('uImpactHitLocal')
    expect(BEAM_CELL_VERTEX).not.toContain('firstCovered')
    expect(BEAM_CELL_VERTEX).not.toContain('IMPACT_SEARCH_STEPS')
    expect(BEAM_CELL_VERTEX).not.toMatch(/smoothstep\(\s*uEntryHalfExtent\.\w+\s*,\s*uEntryHalfExtent\.\w+\s*-/)
    expect(BEAM_CELL_VERTEX).not.toMatch(/smoothstep\(\s*0\.65\s*,\s*0\.35/)
  })

  it('não desenha fio de luz dentro do prisma: o feixe para na face de entrada e o leque nasce na saída', () => {
    expect(BEAM_CELL_VERTEX).not.toMatch(/innerLight|uInner/)
    expect(BEAM_CELL_VERTEX).toMatch(/vLight\s*=\s*max\(max\(beamLight,\s*impact\),\s*swallow\)/)
    // O candle atravessa o ponto quente à vista: no eixo, o feixe tem prioridade sobre o impacto.
    expect(BEAM_CELL_VERTEX).toMatch(/isImpact\s*=\s*impact > beamLight && !isBeamOnTop/)
  })

  it('com a face de entrada de costas, o prisma engole o candle: comprime na borda e solta lampejo na cor dele', () => {
    expect(BEAM_CELL_VERTEX).toContain('SWALLOW_CELLS')
    expect(BEAM_CELL_VERTEX).toContain('crunch')
    expect(BEAM_CELL_VERTEX).toContain('getPulseInk(swallowedSeed)')
    expect(BEAM_CELL_VERTEX).toContain('step(PULSE_HEAD, edgeBlockPhase)')
    expect(BEAM_CELL_VERTEX).toMatch(/backFacing\s*=\s*1\.0\s*-\s*uBeamOverFace/)
    expect(BEAM_CELL_VERTEX).toMatch(/swallow\s*=\s*swallowCore\s*\*.*backFacing/)
  })

  it('os dados de mercado correm pelo feixe só como candles verdes e vermelhos, sem candle branco', () => {
    expect(BEAM_CELL_VERTEX).toContain('varying vec3 vInk')
    expect(BEAM_CELL_FRAGMENT).toContain('vInk')
    // Fila sem trégua: todo bloco é candle e o ponto quente fica na cor do último engolido.
    expect(BEAM_CELL_VERTEX).not.toMatch(/step\(0\.08, (arrivedSeed|pulseSeed)\)/)
    expect(BEAM_CELL_VERTEX).toContain('step(PULSE_HEAD, blockPhase)')
    expect(BEAM_CELL_VERTEX).toContain('float pulse = getPulseShape(fract(getPulsePhase(worldDistance)))')
    expect(BEAM_CELL_VERTEX).toMatch(/impactInk = mix\(getPulseInk\(arrivedSeed\)/)
    expect(BEAM_CELL_VERTEX).not.toContain('step(0.45,')
  })

  it('nada acende dentro do prisma: os glifos dele só leem o cromo e a luz para na silhueta', () => {
    expect(ASCII_PARTICLE_VERTEX).not.toMatch(/uEntry|uExit|vPathInk|uImpact/)
    expect(BEAM_CELL_VERTEX).toContain('isOutside')
  })
})

describe('leque iridescente do espectro', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    const declared = [...FAN_FRAGMENT.matchAll(/^uniform\s+\w+\s+(\w+)/gm)].map(match => match[1])
    expect(declared).toEqual(expect.arrayContaining(['uTime', 'uIntensity', 'uExit', 'uTopAngle', 'uSpread', 'uLength']))
    expect(getDeclaredNames(FAN_FRAGMENT).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
  })

  it('pinta uma folha contínua: a posição no leque vem do ângulo, não de filetes, e nasce perto do ponto quente', () => {
    expect(FAN_FRAGMENT).toContain('atan(')
    expect(FAN_FRAGMENT).toContain('smoothstep(0.0, 0.05, distanceFromExit)')
    expect(FAN_FRAGMENT).not.toMatch(/#version|bout\s+vec4/)
  })
})

describe('bordinha do prisma', () => {
  it('é a mesma conta no prisma e no relevo, que some só embaixo dos traços', () => {
    for (const source of [ASCII_PARTICLE_VERTEX, TERRAIN_GLYPH_FRAGMENT]) {
      expect(source).toContain('float getOutlineWeight(')
      expect(getUniforms(source)).toContain('uOutline')
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('* (1.0 - stroke)')
  })

  it('só vence onde o reflexo é mais fraco e respeita a saída limpa da luz', () => {
    const outlineIndex = ASCII_PARTICLE_VERTEX.indexOf('if (outline > vBrightness) {')
    expect(outlineIndex).toBeGreaterThan(-1)
    expect(outlineIndex).toBeLessThan(ASCII_PARTICLE_VERTEX.indexOf('vEnergy = smoothstep(0.04, 0.62, vBrightness);'))
    expect(outlineIndex).toBeLessThan(ASCII_PARTICLE_VERTEX.indexOf('float lightClear ='))
    // O peso do traço sobe e desce aos poucos: a silhueta líquida não faz a linha cintilar.
    expect(ASCII_PARTICLE_VERTEX).toContain('vAlpha = outlineWeight;')
  })
})

describe('relevo ao fundo', () => {
  it('declara os uniforms que o motor envia, sem palavras reservadas', () => {
    expect(getUniforms(TERRAIN_FIELD_FRAGMENT)).toEqual(expect.arrayContaining(['uCell', 'uResolution', 'uTime', 'uEye', 'uViewProjection', 'uClipToWorld', 'uLoopUnit']))
    expect(getUniforms(TERRAIN_GLYPH_FRAGMENT)).toEqual(expect.arrayContaining([
      'uTerrain', 'uGrid', 'uCell', 'uResolution', 'uPresence', 'uPrism', 'uSpectrum', 'uLabelMask', 'uTestRect', 'uTestMetrics', 'uFrom', 'uTo',
    ]))
    for (const source of [TERRAIN_FIELD_FRAGMENT, TERRAIN_GLYPH_FRAGMENT]) {
      expect(getDeclaredNames(source).filter(name => RESERVED_WORDS.includes(name))).toEqual([])
    }
  })

  it('nunca chega à energia de + e *, que são do prisma', () => {
    const limit = Number(TERRAIN_GLYPH_FRAGMENT.match(/const float MAX_ENERGY = ([\d.]+)/)?.[1])
    expect(limit).toBeGreaterThan(0.42)
    expect(limit).toBeLessThan(0.78)
  })

  it('volta a aparecer onde o cursor ou o sinal tirou os símbolos do lugar, sem deixar um buraco preto', () => {
    expect(getUniforms(TERRAIN_GLYPH_FRAGMENT)).toEqual(expect.arrayContaining(['uState', 'uBurstState', 'uScatterAmount']))
    // A explosão do sinal só move o prisma; o sopro do cursor move também o leque e o feixe.
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('float prismAway = getAwayAmount(blown + burst, released);')
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('float lightAway = getAwayAmount(blown, released);')
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('clear *= mix(prismClear, 1.0, prismAway);')
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('clear *= mix(spectrumClear * beamClear, 1.0, lightAway);')
  })

  it('encosta no feixe: só some nas casas em que um símbolo dele acende, sem faixa preta em volta', () => {
    // A mesma conta decide quais casas do feixe acendem e quais o relevo libera.
    for (const source of [BEAM_CELL_VERTEX, TERRAIN_GLYPH_FRAGMENT]) {
      expect(source).toContain('float getBeamCore(vec2 fromStart, vec2 along, float worldDistance)')
      expect(source).toContain('float isLit = getBeamLit(cellIndex, core);')
    }
    expect(getUniforms(TERRAIN_GLYPH_FRAGMENT)).toContain('uWorldSpan')
    expect(TERRAIN_GLYPH_FRAGMENT).not.toMatch(/length\(home - nearest\)/)
  })

  it('continua sob a beirada do feixe quando os pontos dela mal aparecem, e cede só ao candle que passa', () => {
    // O mesmo relógio e a mesma forma do candle nos dois desenhos.
    for (const source of [BEAM_CELL_VERTEX, TERRAIN_GLYPH_FRAGMENT]) {
      expect(source).toContain('float pulse = getPulseShape(fract(getPulsePhase(worldDistance)));')
    }
    expect(getUniforms(TERRAIN_GLYPH_FRAGMENT)).toContain('uTime')
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('float beamClear = 1.0 - getBeamCover(core, pulse) * smoothstep(0.04, 0.3, beamLight);')
  })

  it('entra na beirada apagada do prisma, sem linha preta no contorno nem furos no meio do metal', () => {
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('float prismClear = getPrismClear(cellIndex, homeUv);')
    // Só vale a até duas casas da silhueta: no meio, metal escuro continua escondendo o relevo.
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('if (outline > 0.02) return 0.0;')
    // Abaixo do brilho da malha de pontos do interior (cerca de 0.19).
    const limit = Number(TERRAIN_GLYPH_FRAGMENT.match(/const float DARK_METAL = ([\d.]+)/)?.[1])
    expect(limit).toBeGreaterThan(0.1)
    expect(limit).toBeLessThan(0.2)
  })

  it('continua fora dos rótulos e dos gráficos mesmo com os símbolos soprados', () => {
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('float clear = 1.0 - clamp(texture2D(uLabelMask, homeUv).r, 0.0, 1.0);')
    expect(TERRAIN_GLYPH_FRAGMENT).toContain('clear *= getWindowClear(home, uRuleRect, uRulePulse.w, 3.0) * getWindowClear(home, uTestRect, uTestMetrics.z, 3.0);')
  })

  it('só soma luz dentro dos glifos: entre eles fica o preto da página', () => {
    expect(TERRAIN_GLYPH_FRAGMENT).toMatch(/gl_FragColor = vec4\(ink \* coverage \* clear \* uPresence, 1\.0\);/)
  })
})
