<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { dateTime, money } from '../utils/format'

const props = withDefaults(defineProps<{
  series: { id: string; name: string; data: [number, number][]; color?: string; dashed?: boolean }[]
  percentage?: boolean
  height?: number
}>(), { percentage: false, height: 360 })

const element = ref<HTMLDivElement>()
const hidden = ref<string[]>([])
const palette = ['#b6e66a', '#9cb4dd', '#cfb1e9', '#ebc480', '#78dab0']
const lines = computed(() => props.series.map((series, index) => ({ ...series, color: series.color ?? palette[index % palette.length]! })))
let chart: ECharts | undefined
let observer: ResizeObserver | undefined
let compactChart = false

function toggle(id: string) {
  if (hidden.value.includes(id)) hidden.value = hidden.value.filter(value => value !== id)
  else if (lines.value.filter(line => !hidden.value.includes(line.id)).length > 1) hidden.value = [...hidden.value, id]
}

function render() {
  const visible = lines.value.filter(line => !hidden.value.includes(line.id))
  if (!chart || !visible.length) return
  const axisLabel = { color: '#9ba8bd', fontSize: compactChart ? 10 : 12, hideOverlap: true }
  chart.setOption({
    animation: false,
    color: visible.map(item => item.color),
    textStyle: { fontFamily: 'Inter, Segoe UI, sans-serif' },
    grid: { left: 4, right: compactChart ? 58 : 72, top: 18, bottom: 30 },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      backgroundColor: '#1d232d',
      borderColor: '#424e60',
      textStyle: { color: '#f0f2f6', fontSize: compactChart ? 11 : 13 },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: '#313a49' } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { ...axisLabel, formatter: (value: number) => dateTime(value, true) },
    },
    yAxis: {
      type: 'value',
      scale: true,
      position: 'right',
      axisLabel: { ...axisLabel, formatter: (value: number) => `${money(value)}${props.percentage ? '%' : ''}` },
      splitLine: { lineStyle: { color: '#2b3341', type: 'dashed' } },
    },
    series: visible.map(item => ({
      name: item.name,
      type: 'line',
      data: item.data,
      showSymbol: false,
      lineStyle: { width: 1.8, color: item.color, type: item.dashed ? 'dashed' : 'solid' },
      itemStyle: { color: item.color },
      tooltip: { valueFormatter: value => `${money(Number(value))}${props.percentage ? '%' : ''}` },
    })),
  } as EChartsOption, { notMerge: true })
}

onMounted(async () => {
  const [core, charts, components, renderers] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')])
  if (!element.value) return
  core.use([charts.LineChart, components.GridComponent, components.TooltipComponent, renderers.CanvasRenderer])
  chart = core.init(element.value)
  compactChart = chart.getWidth() < 500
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
    <div class="chart-line-controls" role="group" aria-label="Curvas visíveis">
      <button v-for="line in lines" :key="line.id" type="button" :aria-pressed="!hidden.includes(line.id)" @click="toggle(line.id)">
        <span :style="{ color: line.color }" :class="{ dashed: line.dashed }" aria-hidden="true" />{{ line.name }}
      </button>
    </div>
    <div ref="element" class="line-chart" :style="{ '--line-chart-height': `${height}px` }" role="img" aria-label="Curvas de desempenho dos experimentos" />
  </figure>
</template>

<style scoped>
.chart-line-controls { display: flex; flex-wrap: wrap; gap: .25rem; }
.chart-line-controls button { display: inline-flex; align-items: center; gap: .45rem; min-height: 2.75rem; padding: .35rem .55rem; border-radius: .375rem; color: var(--faint); font-size: .8125rem; text-align: start; }
.chart-line-controls button:hover { background: var(--panel-raised); }
.chart-line-controls button[aria-pressed=true] { color: var(--text); }
.chart-line-controls button[aria-pressed=false] { text-decoration: line-through; }
.chart-line-controls span { width: 1rem; flex: none; border-top: 2px solid currentColor; }
.chart-line-controls span.dashed { border-top-style: dashed; }
.line-chart { width: 100%; height: var(--line-chart-height); }
</style>
