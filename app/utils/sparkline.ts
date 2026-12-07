// Desenho do minigráfico de preço: a linha cobre a caixa inteira, do menor ao maior valor.

/** Caminho SVG (atributo `d`) da série `values` numa caixa `width` × `height`, com `padding` em volta. */
export function composeSparklinePath(values: readonly number[], width: number, height: number, padding = 1): string {
  if (values.length < 2) return ''
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const stepX = (width - padding * 2) / (values.length - 1)
  return values.map((value, index) => {
    const x = padding + index * stepX
    // Série parada fica no meio da caixa.
    const y = max === min ? height / 2 : padding + (1 - (value - min) / range) * (height - padding * 2)
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  }).join(' ')
}
