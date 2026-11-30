<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { ema, rsi } from '#shared/motor/indicadores'
import { INTERVALO_MS } from '#shared/types/lab'
import type { LinhaExecucao, Ordem, Sinal } from '#shared/types/api'
import { formatarDinheiro, formatarPreco, formatarDataHora } from '../utils/formatar'
import { GRAFICO, miraGrafico, dicaGrafico } from '../utils/tema-grafico'
const props = withDefaults(defineProps<{ execucoes?: LinhaExecucao[]; ordens?: Ordem[]; sinais?: Sinal[]; mostrarRsi?: boolean; mostrarEma?: boolean; precoMedio?: number }>(), { execucoes: () => [], ordens: () => [], sinais: () => [], mostrarRsi: false, mostrarEma: true, precoMedio: 0 })
const emit = defineEmits<{ inspecionar: [tipo: 'execucao' | 'ordem' | 'sinal', id: string] }>()
const mercado = useMercado(), elemento = ref<HTMLDivElement>()
let grafico: ECharts | undefined, observador: ResizeObserver | undefined, temporizadorAtualizacao: ReturnType<typeof setTimeout> | undefined
let zoom = { start: 55, end: 100 }
let graficoCompacto = false
const tempoCompacto = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
function rotuloTempo(tempo: string) {
  if (mercado.intervalo.value === '1d') return formatarDataHora(Number(tempo), true)
  return graficoCompacto ? tempoCompacto.format(Number(tempo)) : formatarDataHora(Number(tempo))
}

function renderizar() {
  if (!grafico || !mercado.candles.value.length) return
  const candles = mercado.candles.value, tempos = candles.map(c => String(c.abertoEm)), fechamentos = candles.map(c => c.fechamento)
  const baseGradePreco = props.mostrarRsi ? '40%' : '25%'
  const corEixo = GRAFICO.rotuloEixo
  const tamanhoRotuloX = graficoCompacto ? 10 : 12
  const margemGrafico = { left: graficoCompacto ? 10 : 18, right: graficoCompacto ? 76 : 92 }
  const categorias = (mostrarRotulos: boolean) => ({ type: 'category' as const, data: tempos, boundaryGap: true, axisLine: { lineStyle: { color: GRAFICO.linhaEixo } }, axisTick: { show: false }, axisLabel: { show: mostrarRotulos, color: corEixo, fontSize: tamanhoRotuloX, fontFamily: GRAFICO.mono, hideOverlap: true, formatter: rotuloTempo }, splitLine: { show: false }, min: 'dataMin', max: 'dataMax' })
  const eixoY = (indice: number, mostrar = true) => ({ gridIndex: indice, scale: true, position: 'right' as const, splitNumber: 4, axisLabel: { show: mostrar, color: corEixo, fontSize: tamanhoRotuloX, fontFamily: GRAFICO.mono, formatter: (valor: number) => formatarPreco(valor) }, splitLine: { show: indice === 0, lineStyle: { color: GRAFICO.divisao } } })
  const grades: Record<string, unknown>[] = [{ ...margemGrafico, top: 20, bottom: baseGradePreco }, { ...margemGrafico, top: props.mostrarRsi ? '64%' : '80%', height: props.mostrarRsi ? '12%' : '10%' }]
  const eixos: Record<string, unknown>[] = [{ ...categorias(false), gridIndex: 0 }, { ...categorias(!props.mostrarRsi), gridIndex: 1 }]
  const eixosY: Record<string, unknown>[] = [eixoY(0), eixoY(1, false)]
  if (props.mostrarRsi) { grades.push({ ...margemGrafico, top: '81%', height: '12%' }); eixos.push({ ...categorias(true), gridIndex: 2 }); eixosY.push({ ...eixoY(2), min: 0, max: 100, axisLabel: { color: corEixo, fontSize: tamanhoRotuloX, fontFamily: GRAFICO.mono } }) }
  const series: Record<string, unknown>[] = [{ name: 'Preço', type: 'candlestick', data: candles.map(c => [c.abertura, c.fechamento, c.minima, c.maxima]), itemStyle: { color: GRAFICO.alta, color0: GRAFICO.baixa, borderColor: GRAFICO.alta, borderColor0: GRAFICO.baixa }, barMaxWidth: 10, markLine: props.precoMedio > 0 ? { symbol: 'none', silent: true, label: { formatter: 'Preço médio', color: GRAFICO.media, position: 'insideStartTop', fontSize: 12 }, lineStyle: { color: GRAFICO.media, type: 'dashed', opacity: .8 }, data: [{ yAxis: props.precoMedio }] } : undefined }]
  if (props.mostrarEma) {
    for (const [periodo, cor] of [[9, GRAFICO.emaRapida], [21, GRAFICO.emaLenta]] as const) series.push({ name: `EMA ${periodo}`, type: 'line', data: ema(fechamentos, periodo).map(valor => valor ?? '-'), showSymbol: false, lineStyle: { width: 1.2, color: cor }, itemStyle: { color: cor }, connectNulls: false })
  }
  const tempoAgrupado = (tempo: number) => String(Math.floor(tempo / INTERVALO_MS[mercado.intervalo.value]) * INTERVALO_MS[mercado.intervalo.value])
  for (const lado of ['BUY', 'SELL'] as const) {
    const negociacoes = props.execucoes.filter(linha => linha.execucao.lado === lado && tempos.includes(tempoAgrupado(linha.execucao.tempo)))
    series.push({ name: lado === 'BUY' ? 'Compra executada' : 'Venda executada', type: 'scatter', symbol: 'triangle', symbolRotate: lado === 'SELL' ? 180 : 0, symbolSize: 12, z: 10, itemStyle: { color: lado === 'BUY' ? GRAFICO.alta : GRAFICO.baixa, borderColor: GRAFICO.contornoMarcador, borderWidth: 1.5 }, data: negociacoes.map(linha => ({ value: [tempoAgrupado(linha.execucao.tempo), Number(linha.execucao.preco)], name: `${lado === 'BUY' ? 'Compra' : 'Venda'} · ${formatarDinheiro(linha.execucao.quantidade, 6)} · ${formatarPreco(linha.execucao.preco)} USDT`, tipo: 'execucao', id: linha.execucao.id })), tooltip: { formatter: (parametros: unknown) => (parametros as { name: string }).name } })
  }
  const pendente = props.ordens.filter(ordem => ['CRIADA', 'ENVIANDO', 'NEW', 'PARTIALLY_FILLED', 'INCERTA'].includes(ordem.status))
  series.push({ name: 'Ordem pendente', type: 'scatter', symbol: 'diamond', symbolSize: 10, itemStyle: { color: GRAFICO.contornoMarcador, borderColor: GRAFICO.pendente, borderWidth: 2 }, data: pendente.map(ordem => ({ value: [tempoAgrupado(new Date(ordem.criadoEm).getTime()), Number(ordem.valorCotacao) && Number(ordem.quantidade) ? Number(ordem.valorCotacao) / Number(ordem.quantidade) : candles.at(-1)?.fechamento], name: `Ordem ${ordem.lado === 'BUY' ? 'de compra' : 'de venda'} aguardando confirmação`, tipo: 'ordem', id: ordem.id })), tooltip: { formatter: (parametros: unknown) => (parametros as { name: string }).name } })
  series.push({ name: 'Sinal', type: 'scatter', symbol: 'circle', symbolSize: 7, z: 8, data: props.sinais.filter(sinal => sinal.decisao !== 'MANTER' && tempos.includes(tempoAgrupado(sinal.candleEm))).map(sinal => ({ value: [tempoAgrupado(sinal.candleEm), candles.find(c => String(c.abertoEm) === tempoAgrupado(sinal.candleEm))?.fechamento], name: `Sinal de ${sinal.decisao === 'BUY' ? 'compra' : 'venda'} · ${sinal.motivo}`, tipo: 'sinal', id: sinal.id, itemStyle: { color: GRAFICO.contornoMarcador, borderWidth: 1.5, borderColor: sinal.decisao === 'BUY' ? GRAFICO.alta : GRAFICO.baixa } })), tooltip: { formatter: (parametros: unknown) => (parametros as { name: string }).name } })
  series.push({ name: 'Volume', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: candles.map(c => ({ value: c.volume, itemStyle: { color: c.fechamento >= c.abertura ? GRAFICO.volumeAlta : GRAFICO.volumeBaixa } })), barMaxWidth: 10 })
  if (props.mostrarRsi) series.push({ name: 'RSI 14', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: rsi(fechamentos, 14).map(v => v ?? '-'), showSymbol: false, lineStyle: { color: GRAFICO.rsi, width: 1.2 }, itemStyle: { color: GRAFICO.rsi }, markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: GRAFICO.faixaRsi, type: 'dashed' }, data: [{ yAxis: 30 }, { yAxis: 70 }] } })
  grafico.setOption({ animation: false, backgroundColor: 'transparent', textStyle: { fontFamily: GRAFICO.fonte }, grid: grades, xAxis: eixos, yAxis: eixosY, axisPointer: { link: [{ xAxisIndex: 'all' }] }, tooltip: { trigger: 'axis', ...dicaGrafico(graficoCompacto), axisPointer: { type: 'cross', ...miraGrafico, label: { ...miraGrafico.label, precision: 4 } } }, dataZoom: [{ type: 'inside', xAxisIndex: props.mostrarRsi ? [0, 1, 2] : [0, 1], ...zoom, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', preventDefaultMouseMove: false }], series } as EChartsOption, { notMerge: true, lazyUpdate: true })
}
function agendarRenderizacao() { clearTimeout(temporizadorAtualizacao); temporizadorAtualizacao = setTimeout(renderizar, 180) }
onMounted(async () => {
  const [nucleo, graficos, componentes, renderizadores] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')])
  if (!elemento.value) return
  nucleo.use([graficos.CandlestickChart, graficos.LineChart, graficos.BarChart, graficos.ScatterChart, componentes.GridComponent, componentes.TooltipComponent, componentes.DataZoomComponent, componentes.MarkLineComponent, renderizadores.CanvasRenderer])
  grafico = nucleo.init(elemento.value, undefined, { renderer: 'canvas' })
  graficoCompacto = grafico.getWidth() < 500
  grafico.on('datazoom', evento => { const e = evento as { start?: number; end?: number; batch?: { start: number; end: number }[] }; const valores = e.batch?.[0] ?? e; zoom = { start: valores.start ?? zoom.start, end: valores.end ?? zoom.end } })
  grafico.on('click', evento => { const dados = (evento as { data?: { tipo?: 'execucao' | 'ordem' | 'sinal'; id?: string } }).data; if (dados?.tipo && dados.id) emit('inspecionar', dados.tipo, dados.id) })
  observador = new ResizeObserver(() => {
    if (!grafico) return
    grafico.resize()
    const compacto = grafico.getWidth() < 500
    if (compacto !== graficoCompacto) {
      graficoCompacto = compacto
      renderizar()
    }
  })
  observador.observe(elemento.value)
  renderizar()
})
watch(() => [mercado.candles.value, props.execucoes, props.ordens, props.sinais, props.mostrarRsi, props.mostrarEma, props.precoMedio], agendarRenderizacao, { deep: false })
watch(() => [mercado.simbolo.value, mercado.intervalo.value], () => { zoom = { start: 55, end: 100 }; agendarRenderizacao() })
onBeforeUnmount(() => { clearTimeout(temporizadorAtualizacao); observador?.disconnect(); grafico?.dispose() })
</script>
<template><div ref="elemento" class="mercado-grafico" role="img" :aria-label="`Candles de ${mercado.simbolo.value}, intervalo ${mercado.intervalo.value}, com compras e vendas demo`" /></template>
