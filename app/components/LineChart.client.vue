<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { formatDateTime, formatMoney } from '../utils/format'
import { CHART, chartCrosshair, composeChartTooltip, fadeColor } from '../utils/chart-theme'

const props = withDefaults(defineProps<{
  series: { id: string; name: string; data: [number, number][]; color?: string; dashed?: boolean }[]
  isPercent?: boolean
  height?: number
}>(), { isPercent: false, height: 360 })

const element = ref<HTMLDivElement>()
const hidden = ref<string[]>([])
const palette = CHART.seriesColors
const lines = computed(() => props.series.map((series, index) => ({ ...series, color: series.color ?? palette[index % palette.length]! })))
let chart: ECharts | undefined
let observer: ResizeObserver | undefined
let isCompactChart = false

function toggle(id: string) {
  if (hidden.value.includes(id)) hidden.value = hidden.value.filter(value => value !== id)
  else if (lines.value.filter(line => !hidden.value.includes(line.id)).length > 1) hidden.value = [...hidden.value, id]
}

function render() {
  const visibleLines = lines.value.filter(line => !hidden.value.includes(line.id))
  if (!chart || !visibleLines.length) return
  const axisLabel = { color: CHART.axisLabel, fontSize: isCompactChart ? 10 : 12, fontFamily: CHART.mono, hideOverlap: true }
  chart.setOption({
    animation: false,
    color: visibleLines.map(item => item.color),
    textStyle: { fontFamily: CHART.source },
    grid: { left: 4, right: isCompactChart ? 58 : 72, top: 18, bottom: 30 },
    tooltip: {
      trigger: 'axis',
      ...composeChartTooltip(isCompactChart),
      axisPointer: { type: 'line', ...chartCrosshair },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: CHART.axisLine } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { ...axisLabel, formatter: (value: number) => formatDateTime(value, true) },
    },
    yAxis: {
      type: 'value',
      scale: true,
      position: 'right',
      axisLabel: { ...axisLabel, formatter: (value: number) => `${formatMoney(value)}${props.isPercent ? '%' : ''}` },
      splitLine: { lineStyle: { color: CHART.split } },
    },
    series: visibleLines.map(item => ({
      name: item.name,
      type: 'line',
      data: item.data,
      showSymbol: false,
      lineStyle: { width: 1.8, color: item.color, type: item.dashed ? 'dashed' : 'solid' },
      itemStyle: { color: item.color },
      // Área suave sob a curva: dá volume sem competir com as outras linhas.
      areaStyle: item.dashed ? undefined : { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: fadeColor(item.color, visibleLines.length > 1 ? 0.08 : 0.16) }, { offset: 1, color: fadeColor(item.color, 0) }] } },
      tooltip: { valueFormatter: value => `${formatMoney(Number(value))}${props.isPercent ? '%' : ''}` },
    })),
  } as EChartsOption, { notMerge: true })
}

onMounted(async () => {
  const [core, charts, components, renderers] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')])
  if (!element.value) return
  core.use([charts.LineChart, components.GridComponent, components.TooltipComponent, renderers.CanvasRenderer])
  chart = core.init(element.value)
  isCompactChart = chart.getWidth() < 500
  observer = new ResizeObserver(() => {
    if (!chart) return
    chart.resize()
    const isCompact = chart.getWidth() < 500
    if (isCompact !== isCompactChart) {
      isCompactChart = isCompact
      render()
    }
  })
  observer.observe(element.value)
  render()
})
watch(lines, () => {
  const remaining = hidden.value.filter(id => lines.value.some(line => line.id === id))
  hidden.value = remaining.length < lines.value.length ? remaining : []
  render()
})
watch(hidden, render)
onBeforeUnmount(() => { observer?.disconnect(); chart?.dispose() })
</script>

<template>
  <figure>
    <div class="line-chart-controls" role="group" aria-label="Curvas visíveis">
      <button v-for="line in lines" :key="line.id" type="button" :aria-pressed="!hidden.includes(line.id)" @click="toggle(line.id)">
        <span :style="{ color: line.color }" :class="{ dashed: line.dashed }" aria-hidden="true" />{{ line.name }}
      </button>
    </div>
    <div ref="element" class="line-chart" :style="{ '--line-chart-height': `${height}px` }" role="img" aria-label="Curvas de desempenho dos experimentos" />
  </figure>
</template>

<style scoped>
.line-chart-controls { display: flex; flex-wrap: wrap; gap: .25rem; }
.line-chart-controls button { display: inline-flex; align-items: center; gap: .45rem; min-height: 2.75rem; padding: .35rem .65rem; border: 1px solid transparent; border-radius: 999px; color: var(--dimmed); font-size: .8125rem; text-align: start; transition: background-color .16s, color .16s, border-color .16s; }
.line-chart-controls button:hover { background: var(--highlight); }
.line-chart-controls button[aria-pressed=true] { border-color: var(--line); background: rgb(255 255 255 / .025); }
.line-chart-controls button[aria-pressed=true] { color: var(--text); }
.line-chart-controls button[aria-pressed=false] { text-decoration: line-through; }
.line-chart-controls span { width: 1rem; flex: none; border-top: 2px solid currentColor; }
.line-chart-controls span.dashed { border-top-style: dashed; }
.line-chart { width: 100%; height: var(--line-chart-height); }
</style>
