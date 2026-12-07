import { describe, expect, it } from 'vitest'
import {
  composeLiveTicker,
  composeRayCardPlacement,
  getRayCardDimensions,
  getRayRange,
  getRayTrendTone,
} from '../app/utils/ray-card'

describe('cotação ao vivo do leque', () => {
  it('monta cotação válida com variação e faixa de 24 h', () => {
    expect(composeLiveTicker(110, 100, 120, 95)).toEqual({
      price: 110,
      changePercent: 10,
      high: 120,
      low: 95,
    })
  })

  it('rejeita preço ou abertura inválidos', () => {
    expect(composeLiveTicker(0, 100, 120, 95)).toBeNull()
    expect(composeLiveTicker(110, -1, 120, 95)).toBeNull()
    expect(composeLiveTicker(Number.NaN, 100, 120, 95)).toBeNull()
  })

  it('preserva preço e variação quando máxima ou mínima vêm ausentes ou inconsistentes', () => {
    expect(composeLiveTicker(110, 100)).toEqual({ price: 110, changePercent: 10, high: null, low: null })
    expect(composeLiveTicker(110, 100, Number.NaN, 95)).toEqual({ price: 110, changePercent: 10, high: null, low: null })
    expect(composeLiveTicker(110, 100, 90, 95)).toEqual({ price: 110, changePercent: 10, high: null, low: null })
    expect(composeLiveTicker(110, 100, 120, 0)).toEqual({ price: 110, changePercent: 10, high: null, low: null })
  })
})

describe('faixa mínima e máxima de 24 h', () => {
  it('prioriza a faixa da cotação quando disponível', () => {
    const ticker = composeLiveTicker(110, 100, 125, 92)
    expect(getRayRange(ticker, [98, 105, 110])).toEqual({ low: 92, high: 125 })
  })

  it('usa os fechamentos dos candles quando a cotação não traz máxima e mínima', () => {
    const ticker = composeLiveTicker(110, 100)
    expect(getRayRange(ticker, [104, 98, 112, 109])).toEqual({ low: 98, high: 112 })
  })

  it('devolve null sem dados válidos e nunca inventa faixa', () => {
    expect(getRayRange(null, undefined)).toBeNull()
    expect(getRayRange(composeLiveTicker(110, 100), [104])).toBeNull()
    expect(getRayRange(composeLiveTicker(110, 100), [104, Number.NaN])).toBeNull()
    expect(getRayRange(composeLiveTicker(110, 100), [0, 104])).toBeNull()
  })
})

describe('posicionamento seguro do cartão de vidro', () => {
  it('posiciona à direita do cursor quando há folga na tela', () => {
    expect(composeRayCardPlacement({
      cursorX: 500,
      cursorY: 400,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 1440,
      layerHeight: 900,
    })).toEqual({ x: 518, y: 400, isFlipped: false })
  })

  it('espelha para a esquerda perto da borda direita sem vazar à esquerda', () => {
    expect(composeRayCardPlacement({
      cursorX: 1250,
      cursorY: 400,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 1440,
      layerHeight: 900,
    })).toEqual({ x: 988, y: 400, isFlipped: true })

    const narrow = composeRayCardPlacement({
      cursorX: 200,
      cursorY: 400,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 420,
      layerHeight: 900,
    })
    expect(narrow.isFlipped).toBe(true)
    expect(narrow.x).toBe(16)
  })

  it('prende verticalmente abaixo da barra superior e acima do rodapé', () => {
    const nearTop = composeRayCardPlacement({
      cursorX: 500,
      cursorY: 40,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 1440,
      layerHeight: 900,
    })
    expect(nearTop.y).toBe(171)

    const nearBottom = composeRayCardPlacement({
      cursorX: 500,
      cursorY: 880,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 1440,
      layerHeight: 900,
    })
    expect(nearBottom.y).toBe(789)
  })

  it('não inverte os limites quando a altura da janela é menor que o cartão mais margens', () => {
    const tight = composeRayCardPlacement({
      cursorX: 500,
      cursorY: 120,
      cardWidth: 244,
      cardHeight: 190,
      layerWidth: 1440,
      layerHeight: 200,
    })
    expect(Number.isFinite(tight.y)).toBe(true)
    expect(tight.y).toBe(100)
  })
})

describe('dimensões e estado visual do cartão no primeiro quadro', () => {
  it('usa dimensões de reserva quando o cartão ainda está vazio no quadro zero', () => {
    expect(getRayCardDimensions(244, 24, false)).toEqual({ width: 244, height: 208 })
    expect(getRayCardDimensions(0, 0, true)).toEqual({ width: 244, height: 208 })
  })

  it('usa dimensões medidas quando o cartão já tem conteúdo montado', () => {
    expect(getRayCardDimensions(244, 212, true)).toEqual({ width: 244, height: 212 })
  })

  it('mantém o tom do gráfico neutro sem cotação ao vivo e segue a variação quando ela chega', () => {
    expect(getRayTrendTone(null)).toBe('neutral')
    expect(getRayTrendTone(undefined)).toBe('neutral')
    expect(getRayTrendTone(composeLiveTicker(100, 100))).toBe('up')
    expect(getRayTrendTone(composeLiveTicker(105, 100))).toBe('up')
    expect(getRayTrendTone(composeLiveTicker(95, 100))).toBe('down')
  })
})
