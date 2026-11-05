<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { dateTime, money } from '../utils/format'
const props = withDefaults(defineProps<{ series: { name: string; data: [number, number][]; color?: string; dashed?: boolean }[]; percentage?: boolean; height?: number }>(), { percentage: false, height: 360 })
const element = ref<HTMLDivElement>()
let chart: ECharts | undefined, observer: ResizeObserver | undefined
function render() {
  chart?.setOption({ animation: false, color: ['#b6e66a', '#7f9bcb', '#ba9bd3', '#e2bb74', '#66cbb5'], grid: { left: 20, right: 96, top: 48, bottom: 42 }, legend: { top: 0, textStyle: { color: '#91a2bc', fontSize: 13 }, icon: 'roundRect', itemWidth: 12, itemHeight: 3 }, tooltip: { trigger: 'axis', renderMode: 'richText', backgroundColor: '#1b2330', borderColor: '#364459', textStyle: { color: '#d3deef', fontSize: 14 } }, xAxis: { type: 'time', axisLine: { lineStyle: { color: '#2a3445' } }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { color: '#71839d', fontSize: 12, formatter: (value: number) => dateTime(value, true) } }, yAxis: { type: 'value', scale: true, position: 'right', axisLabel: { color: '#71839d', fontSize: 12, formatter: (value: number) => `${money(value)}${props.percentage ? '%' : ''}` }, splitLine: { lineStyle: { color: '#222c3b', type: 'dashed' } } }, series: props.series.map(item => ({ name: item.name, type: 'line', data: item.data, showSymbol: false, smooth: false, lineStyle: { width: 1.8, ...(item.color ? { color: item.color } : {}), type: item.dashed ? 'dashed' : 'solid' }, ...(item.color ? { itemStyle: { color: item.color } } : {}) })) } as EChartsOption, { notMerge: true })
}
onMounted(async () => { const [core, charts, components, renderers] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')]); if (!element.value) return; core.use([charts.LineChart, components.GridComponent, components.TooltipComponent, components.LegendComponent, renderers.CanvasRenderer]); chart = core.init(element.value); observer = new ResizeObserver(() => chart?.resize()); observer.observe(element.value); render() })
watch(() => props.series, render, { deep: true })
onBeforeUnmount(() => { observer?.disconnect(); chart?.dispose() })
</script>
<template><div ref="element" :style="{ width: '100%', height: `${height}px` }" role="img" aria-label="Curvas de desempenho dos experimentos" /></template>
