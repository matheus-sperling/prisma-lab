// Tema único dos gráficos (ECharts), alinhado aos tokens de main.css: eixos discretos, grade quase
// invisível, tooltip no estilo dos painéis e as mesmas cores de alta/baixa do fundo de candles.
export const CHART = {
  source: "'Geist Variable', 'Geist', 'Segoe UI', sans-serif",
  mono: "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace",
  axisLabel: '#7c8596',
  axisLine: 'rgba(255, 255, 255, 0.08)',
  split: 'rgba(255, 255, 255, 0.05)',
  up: '#78dab0',
  down: '#ff9aa6',
  volumeUp: 'rgba(120, 218, 176, 0.26)',
  volumeDown: 'rgba(255, 154, 166, 0.26)',
  fastEma: '#ebc480',
  slowEma: '#bdadf0',
  rsi: '#bdadf0',
  rsiBand: 'rgba(189, 173, 240, 0.35)',
  average: '#a9c4f2',
  pending: '#ebc480',
  markerOutline: '#07080a',
  seriesColors: ['#b6e66a', '#86d8f0', '#bdadf0', '#ebc480', '#78dab0'],
  /** Referência "comprar e manter" nos testes históricos (linha tracejada). */
  benchmark: '#9cb4dd',
} as const

export function composeChartTooltip(isCompact: boolean) {
  return {
    renderMode: 'richText' as const,
    confine: true,
    backgroundColor: 'rgba(20, 22, 27, 0.97)',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: '#eef0f3', fontFamily: CHART.mono, fontSize: isCompact ? 11 : 12 },
  }
}

export const chartCrosshair = {
  lineStyle: { color: 'rgba(255, 255, 255, 0.22)', type: 'dashed' as const },
  label: { backgroundColor: '#1c1f26', color: '#eef0f3', fontFamily: CHART.mono, borderColor: 'rgba(255, 255, 255, 0.14)', borderWidth: 1 },
}

// Cor com transparência a partir de um hex (#rrggbb), para áreas sob as linhas.
export function fadeColor(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}
