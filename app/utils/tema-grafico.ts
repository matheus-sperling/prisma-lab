// Tema único dos gráficos (ECharts), alinhado aos tokens de main.css: eixos discretos, grade quase
// invisível, tooltip no estilo dos painéis e as mesmas cores de alta/baixa do fundo de candles.
export const GRAFICO = {
  fonte: "'Geist Variable', 'Geist', 'Segoe UI', sans-serif",
  mono: "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace",
  rotuloEixo: '#7c8596',
  linhaEixo: 'rgba(255, 255, 255, 0.08)',
  divisao: 'rgba(255, 255, 255, 0.05)',
  alta: '#78dab0',
  baixa: '#ff9aa6',
  volumeAlta: 'rgba(120, 218, 176, 0.26)',
  volumeBaixa: 'rgba(255, 154, 166, 0.26)',
  emaRapida: '#ebc480',
  emaLenta: '#bdadf0',
  rsi: '#bdadf0',
  faixaRsi: 'rgba(189, 173, 240, 0.35)',
  media: '#a9c4f2',
  pendente: '#ebc480',
  contornoMarcador: '#07080a',
  coresSeries: ['#b6e66a', '#86d8f0', '#bdadf0', '#ebc480', '#78dab0'],
  /** Referência "comprar e manter" nos testes históricos (linha tracejada). */
  referencia: '#9cb4dd',
} as const

export function dicaGrafico(compacto: boolean) {
  return {
    renderMode: 'richText' as const,
    confine: true,
    backgroundColor: 'rgba(20, 22, 27, 0.97)',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: '#eef0f3', fontFamily: GRAFICO.mono, fontSize: compacto ? 11 : 12 },
  }
}

export const miraGrafico = {
  lineStyle: { color: 'rgba(255, 255, 255, 0.22)', type: 'dashed' as const },
  label: { backgroundColor: '#1c1f26', color: '#eef0f3', fontFamily: GRAFICO.mono, borderColor: 'rgba(255, 255, 255, 0.14)', borderWidth: 1 },
}

// Cor com transparência a partir de um hex (#rrggbb), para áreas sob as linhas.
export function esmaecerCor(hex: string, alfa: number): string {
  const valor = Number.parseInt(hex.slice(1), 16)
  return `rgba(${(valor >> 16) & 255}, ${(valor >> 8) & 255}, ${valor & 255}, ${alfa})`
}
