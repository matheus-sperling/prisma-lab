// Desenho do minigráfico de preço: a linha cobre a caixa inteira, do menor ao maior valor.

export interface SparklinePoint { x: number; y: number }

export interface SparklineGeometry {
  linePath: string
  areaPath: string
  openY: number
  lastPoint: SparklinePoint
}

/** Geometria completa do minigráfico (linha, área em degradê, abertura e ponto final). */
export function composeSparklineGeometry(
  values: readonly number[],
  width: number,
  height: number,
  paddingX = 2,
  paddingY = 4,
): SparklineGeometry | null {
  if (values.length < 2 || values.some(value => !Number.isFinite(value))) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const stepX = (width - paddingX * 2) / (values.length - 1)
  const points = values.map((value, index) => ({
    x: paddingX + index * stepX,
    // Série parada fica no meio da caixa.
    y: max === min ? height / 2 : paddingY + (1 - (value - min) / range) * (height - paddingY * 2),
  }))
  const linePath = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const firstPoint = points[0]!
  const lastPoint = points[points.length - 1]!
  const baselineY = Math.max(0, height - 1)
  const areaPath = `${linePath} L${lastPoint.x.toFixed(1)} ${baselineY.toFixed(1)} L${firstPoint.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
  return {
    linePath,
    areaPath,
    openY: Number(firstPoint.y.toFixed(1)),
    lastPoint: { x: Number(lastPoint.x.toFixed(1)), y: Number(lastPoint.y.toFixed(1)) },
  }
}

/** Caminho SVG (atributo `d`) da série `values` numa caixa `width` × `height`, com `padding` em volta. */
export function composeSparklinePath(values: readonly number[], width: number, height: number, padding = 1): string {
  return composeSparklineGeometry(values, width, height, padding, padding)?.linePath ?? ''
}
