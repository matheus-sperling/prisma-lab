/**
 * Vidro líquido por refração: o cartão é uma placa de vidro com a borda arredondada como uma lente.
 * A luz que atravessa a faixa curva da borda se desvia (lei de Snell) e o fundo aparece puxado de
 * dentro para fora; no miolo plano nada se desvia. O resultado vira um mapa de deslocamento para o
 * feDisplacementMap de um filtro SVG usado no backdrop-filter (Chromium).
 */

/** Largura em px da faixa curva da borda; dentro dela a placa é plana. */
export const BEZEL_WIDTH = 16
/** Índice de refração da água: a lente fica macia, sem distorção de vidro de garrafa. */
export const REFRACTIVE_INDEX = 1.33
/** Espessura em px da placa por baixo da curva; mais espessa, mais forte o desvio. */
const BASE_THICKNESS = 16
/** Largura em px do brilho especular que contorna a borda. */
const SPECULAR_WIDTH = 2.5
const SPECULAR_STRENGTH = .55
/** Luz rasante vinda do alto, um pouco da esquerda. */
const LIGHT_X = -.3 / Math.hypot(.3, 1)
const LIGHT_Y = -1 / Math.hypot(.3, 1)

export interface GlassShape {
  width: number
  height: number
  radius: number
}

export interface DisplacementMap {
  data: Uint8ClampedArray
  /** Valor do atributo scale do feDisplacementMap (o dobro do maior desvio, em px). */
  scale: number
}

/** Altura normalizada da superfície (0 na borda, 1 onde a placa fica plana): perfil squircle convexo. */
export function getSurfaceHeight(distance: number): number {
  if (distance <= 0) return 0
  if (distance >= BEZEL_WIDTH) return 1
  const progress = distance / BEZEL_WIDTH
  return (1 - (1 - progress) ** 4) ** .25
}

/** Quanto, em px, a luz que entra a `distance` px da borda se desvia em direção ao centro. */
export function getRefractionOffset(distance: number): number {
  if (distance >= BEZEL_WIDTH) return 0
  const step = .01
  const start = Math.max(distance, 0)
  const end = Math.min(start + step, BEZEL_WIDTH)
  // Inclinação da superfície em px/px; a curva tem a mesma altura que a largura da faixa.
  const slope = (getSurfaceHeight(end) - getSurfaceHeight(start)) * BEZEL_WIDTH / (end - start)
  const incidence = Math.atan(slope)
  const refraction = Math.asin(Math.sin(incidence) / REFRACTIVE_INDEX)
  const thickness = BASE_THICKNESS + getSurfaceHeight(start) * BEZEL_WIDTH
  return Math.tan(incidence - refraction) * thickness
}

/**
 * Distância até o contorno do retângulo arredondado (positiva para dentro) e normal do contorno
 * apontando para fora, para o ponto (x, y) com origem no canto do cartão.
 */
function getEdgeGeometry(x: number, y: number, { width, height, radius }: GlassShape) {
  const halfWidth = width / 2
  const halfHeight = height / 2
  const pointX = x - halfWidth
  const pointY = y - halfHeight
  const cornerX = Math.abs(pointX) - (halfWidth - radius)
  const cornerY = Math.abs(pointY) - (halfHeight - radius)
  const signX = pointX < 0 ? -1 : 1
  const signY = pointY < 0 ? -1 : 1
  if (cornerX > 0 && cornerY > 0) {
    const length = Math.hypot(cornerX, cornerY)
    return { distance: radius - length, normalX: signX * cornerX / length, normalY: signY * cornerY / length }
  }
  if (cornerX > cornerY) return { distance: radius - cornerX, normalX: signX, normalY: 0 }
  return { distance: radius - cornerY, normalX: 0, normalY: signY }
}

const MAX_OFFSET = (() => {
  let max = 0
  for (let distance = 0; distance < BEZEL_WIDTH; distance += .05) max = Math.max(max, getRefractionOffset(distance))
  return max
})()

/** Mapa RGBA do cartão: R e G guardam o desvio em x e y em torno de 128 (parado). */
export function composeDisplacementMap(shape: GlassShape): DisplacementMap {
  const { width, height } = shape
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { distance, normalX, normalY } = getEdgeGeometry(x + .5, y + .5, shape)
      const offset = distance >= 0 ? getRefractionOffset(distance) / MAX_OFFSET : 0
      const index = (y * width + x) * 4
      // O fundo vem de dentro: o desvio aponta contra a normal de fora.
      data[index] = 128 + Math.round(-normalX * offset * 127)
      data[index + 1] = 128 + Math.round(-normalY * offset * 127)
      data[index + 2] = 128
      data[index + 3] = 255
    }
  }
  return { data, scale: MAX_OFFSET * 2 }
}

/** Brilho branco na borda (alfa), mais forte do lado da luz e fraco do lado oposto. */
export function composeSpecularMap(shape: GlassShape): Uint8ClampedArray {
  const { width, height } = shape
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { distance, normalX, normalY } = getEdgeGeometry(x + .5, y + .5, shape)
      if (distance < 0 || distance >= SPECULAR_WIDTH) continue
      const rim = (1 - distance / SPECULAR_WIDTH) ** 1.5
      const facing = normalX * LIGHT_X + normalY * LIGHT_Y
      const light = .15 + Math.max(facing, 0) * .85 + Math.max(-facing, 0) * .3
      const index = (y * width + x) * 4
      data[index] = 255
      data[index + 1] = 255
      data[index + 2] = 255
      data[index + 3] = Math.round(rim * light * SPECULAR_STRENGTH * 255)
    }
  }
  return data
}
