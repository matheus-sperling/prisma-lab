<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { ema, rsi } from '#shared/engine/indicators'
import { INTERVAL_MS } from '#shared/types/lab'
import type { FillRow, Order, Signal } from '#shared/types/api'
import { money, price, dateTime } from '../utils/format'
import { CHART, chartCrosshair, chartTooltip } from '../utils/chart-theme'
const props = withDefaults(defineProps<{ fills?: FillRow[]; orders?: Order[]; signals?: Signal[]; showRsi?: boolean; showEma?: boolean; averagePrice?: number }>(), { fills: () => [], orders: () => [], signals: () => [], showRsi: false, showEma: true, averagePrice: 0 })
const emit = defineEmits<{ inspect: [kind: 'fill' | 'order' | 'signal', id: string] }>()
const market = useMarket(), element = ref<HTMLDivElement>()
let chart: ECharts | undefined, observer: ResizeObserver | undefined, updateTimer: ReturnType<typeof setTimeout> | undefined
let zoom = { start: 55, end: 100 }
let compactChart = false
const compactTime = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
function timeLabel(time: string) {
  if (market.interval.value === '1d') return dateTime(Number(time), true)
  return compactChart ? compactTime.format(Number(time)) : dateTime(Number(time))
}

function render() {
  if (!chart || !market.candles.value.length) return
  const candles = market.candles.value, times = candles.map(c => String(c.openTime)), closes = candles.map(c => c.close)
  const priceGridBottom = props.showRsi ? '40%' : '25%'
  const axisColor = CHART.axisLabel
  const xLabelSize = compactChart ? 10 : 12
  const chartInset = { left: compactChart ? 10 : 18, right: compactChart ? 76 : 92 }
  const categories = (showLabels: boolean) => ({ type: 'category' as const, data: times, boundaryGap: true, axisLine: { lineStyle: { color: CHART.axisLine } }, axisTick: { show: false }, axisLabel: { show: showLabels, color: axisColor, fontSize: xLabelSize, fontFamily: CHART.mono, hideOverlap: true, formatter: timeLabel }, splitLine: { show: false }, min: 'dataMin', max: 'dataMax' })
  const yAxis = (index: number, show = true) => ({ gridIndex: index, scale: true, position: 'right' as const, splitNumber: 4, axisLabel: { show, color: axisColor, fontSize: xLabelSize, fontFamily: CHART.mono, formatter: (value: number) => price(value) }, splitLine: { show: index === 0, lineStyle: { color: CHART.split } } })
  const grids: Record<string, unknown>[] = [{ ...chartInset, top: 20, bottom: priceGridBottom }, { ...chartInset, top: props.showRsi ? '64%' : '80%', height: props.showRsi ? '12%' : '10%' }]
  const axes: Record<string, unknown>[] = [{ ...categories(false), gridIndex: 0 }, { ...categories(!props.showRsi), gridIndex: 1 }]
  const ys: Record<string, unknown>[] = [yAxis(0), yAxis(1, false)]
  if (props.showRsi) { grids.push({ ...chartInset, top: '81%', height: '12%' }); axes.push({ ...categories(true), gridIndex: 2 }); ys.push({ ...yAxis(2), min: 0, max: 100, axisLabel: { color: axisColor, fontSize: xLabelSize, fontFamily: CHART.mono } }) }
  const series: Record<string, unknown>[] = [{ name: 'Preço', type: 'candlestick', data: candles.map(c => [c.open, c.close, c.low, c.high]), itemStyle: { color: CHART.up, color0: CHART.down, borderColor: CHART.up, borderColor0: CHART.down }, barMaxWidth: 10, markLine: props.averagePrice > 0 ? { symbol: 'none', silent: true, label: { formatter: 'Preço médio', color: CHART.average, position: 'insideStartTop', fontSize: 12 }, lineStyle: { color: CHART.average, type: 'dashed', opacity: .8 }, data: [{ yAxis: props.averagePrice }] } : undefined }]
  if (props.showEma) {
    for (const [period, color] of [[9, CHART.emaFast], [21, CHART.emaSlow]] as const) series.push({ name: `EMA ${period}`, type: 'line', data: ema(closes, period).map(value => value ?? '-'), showSymbol: false, lineStyle: { width: 1.2, color }, itemStyle: { color }, connectNulls: false })
  }
  const groupedTime = (time: number) => String(Math.floor(time / INTERVAL_MS[market.interval.value]) * INTERVAL_MS[market.interval.value])
  for (const side of ['BUY', 'SELL'] as const) {
    const trades = props.fills.filter(row => row.fill.side === side && times.includes(groupedTime(row.fill.time)))
    series.push({ name: side === 'BUY' ? 'Compra executada' : 'Venda executada', type: 'scatter', symbol: 'triangle', symbolRotate: side === 'SELL' ? 180 : 0, symbolSize: 12, z: 10, itemStyle: { color: side === 'BUY' ? CHART.up : CHART.down, borderColor: CHART.markerStroke, borderWidth: 1.5 }, data: trades.map(row => ({ value: [groupedTime(row.fill.time), Number(row.fill.price)], name: `${side === 'BUY' ? 'Compra' : 'Venda'} · ${money(row.fill.quantity, 6)} · ${price(row.fill.price)} USDT`, kind: 'fill', id: row.fill.id })), tooltip: { formatter: (params: unknown) => (params as { name: string }).name } })
  }
  const pending = props.orders.filter(order => ['CREATED', 'SENDING', 'NEW', 'PARTIALLY_FILLED', 'UNKNOWN'].includes(order.status))
  series.push({ name: 'Ordem pendente', type: 'scatter', symbol: 'diamond', symbolSize: 10, itemStyle: { color: CHART.markerStroke, borderColor: CHART.pending, borderWidth: 2 }, data: pending.map(order => ({ value: [groupedTime(new Date(order.createdAt).getTime()), Number(order.quoteAmount) && Number(order.quantity) ? Number(order.quoteAmount) / Number(order.quantity) : candles.at(-1)?.close], name: `Ordem ${order.side === 'BUY' ? 'de compra' : 'de venda'} aguardando confirmação`, kind: 'order', id: order.id })), tooltip: { formatter: (params: unknown) => (params as { name: string }).name } })
  series.push({ name: 'Sinal', type: 'scatter', symbol: 'circle', symbolSize: 7, z: 8, data: props.signals.filter(signal => signal.decision !== 'HOLD' && times.includes(groupedTime(signal.candleTime))).map(signal => ({ value: [groupedTime(signal.candleTime), candles.find(c => String(c.openTime) === groupedTime(signal.candleTime))?.close], name: `Sinal de ${signal.decision === 'BUY' ? 'compra' : 'venda'} · ${signal.reason}`, kind: 'signal', id: signal.id, itemStyle: { color: CHART.markerStroke, borderWidth: 1.5, borderColor: signal.decision === 'BUY' ? CHART.up : CHART.down } })), tooltip: { formatter: (params: unknown) => (params as { name: string }).name } })
  series.push({ name: 'Volume', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: candles.map(c => ({ value: c.volume, itemStyle: { color: c.close >= c.open ? CHART.upVolume : CHART.downVolume } })), barMaxWidth: 10 })
  if (props.showRsi) series.push({ name: 'RSI 14', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: rsi(closes, 14).map(v => v ?? '-'), showSymbol: false, lineStyle: { color: CHART.rsi, width: 1.2 }, itemStyle: { color: CHART.rsi }, markLine: { symbol: 'none', silent: true, label: { show: false }, lineStyle: { color: CHART.rsiBand, type: 'dashed' }, data: [{ yAxis: 30 }, { yAxis: 70 }] } })
  chart.setOption({ animation: false, backgroundColor: 'transparent', textStyle: { fontFamily: CHART.font }, grid: grids, xAxis: axes, yAxis: ys, axisPointer: { link: [{ xAxisIndex: 'all' }] }, tooltip: { trigger: 'axis', ...chartTooltip(compactChart), axisPointer: { type: 'cross', ...chartCrosshair, label: { ...chartCrosshair.label, precision: 4 } } }, dataZoom: [{ type: 'inside', xAxisIndex: props.showRsi ? [0, 1, 2] : [0, 1], ...zoom, filterMode: 'filter', zoomOnMouseWheel: 'ctrl', preventDefaultMouseMove: false }], series } as EChartsOption, { notMerge: true, lazyUpdate: true })
}
function scheduleRender() { clearTimeout(updateTimer); updateTimer = setTimeout(render, 180) }
onMounted(async () => {
  const [core, charts, components, renderers] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')])
  if (!element.value) return
  core.use([charts.CandlestickChart, charts.LineChart, charts.BarChart, charts.ScatterChart, components.GridComponent, components.TooltipComponent, components.DataZoomComponent, components.MarkLineComponent, renderers.CanvasRenderer])
  chart = core.init(element.value, undefined, { renderer: 'canvas' })
  compactChart = chart.getWidth() < 500
  chart.on('datazoom', event => { const e = event as { start?: number; end?: number; batch?: { start: number; end: number }[] }; const values = e.batch?.[0] ?? e; zoom = { start: values.start ?? zoom.start, end: values.end ?? zoom.end } })
  chart.on('click', event => { const data = (event as { data?: { kind?: 'fill' | 'order' | 'signal'; id?: string } }).data; if (data?.kind && data.id) emit('inspect', data.kind, data.id) })
  observer = new ResizeObserver(() => {
    if (!chart) return
    chart.resize()
    const compact = chart.getWidth() < 500
    if (compact !== compactChart) {
      compactChart = compact
      render()
    }
  })
  observer.observe(element.value)
  render()
})
watch(() => [market.candles.value, props.fills, props.orders, props.signals, props.showRsi, props.showEma, props.averagePrice], scheduleRender, { deep: false })
watch(() => [market.symbol.value, market.interval.value], () => { zoom = { start: 55, end: 100 }; scheduleRender() })
onBeforeUnmount(() => { clearTimeout(updateTimer); observer?.disconnect(); chart?.dispose() })
</script>
<template><div ref="element" class="market-chart" role="img" :aria-label="`Candles de ${market.symbol.value}, intervalo ${market.interval.value}, com compras e vendas demo`" /></template>
