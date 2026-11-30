<script setup lang="ts">
import type { ECharts, EChartsOption } from 'echarts'
import { formatarDataHora, formatarDinheiro } from '../utils/formatar'
import { GRAFICO, miraGrafico, dicaGrafico, esmaecerCor } from '../utils/tema-grafico'

const props = withDefaults(defineProps<{
  series: { id: string; nome: string; dados: [number, number][]; cor?: string; tracejada?: boolean }[]
  percentual?: boolean
  altura?: number
}>(), { percentual: false, altura: 360 })

const elemento = ref<HTMLDivElement>()
const oculto = ref<string[]>([])
const paleta = GRAFICO.coresSeries
const linhas = computed(() => props.series.map((serie, indice) => ({ ...serie, cor: serie.cor ?? paleta[indice % paleta.length]! })))
let grafico: ECharts | undefined
let observador: ResizeObserver | undefined
let graficoCompacto = false

function alternar(id: string) {
  if (oculto.value.includes(id)) oculto.value = oculto.value.filter(valor => valor !== id)
  else if (linhas.value.filter(linha => !oculto.value.includes(linha.id)).length > 1) oculto.value = [...oculto.value, id]
}

function renderizar() {
  const visivel = linhas.value.filter(linha => !oculto.value.includes(linha.id))
  if (!grafico || !visivel.length) return
  const rotuloEixo = { color: GRAFICO.rotuloEixo, fontSize: graficoCompacto ? 10 : 12, fontFamily: GRAFICO.mono, hideOverlap: true }
  grafico.setOption({
    animation: false,
    color: visivel.map(item => item.cor),
    textStyle: { fontFamily: GRAFICO.fonte },
    grid: { left: 4, right: graficoCompacto ? 58 : 72, top: 18, bottom: 30 },
    tooltip: {
      trigger: 'axis',
      ...dicaGrafico(graficoCompacto),
      axisPointer: { type: 'line', ...miraGrafico },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: GRAFICO.linhaEixo } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { ...rotuloEixo, formatter: (valor: number) => formatarDataHora(valor, true) },
    },
    yAxis: {
      type: 'value',
      scale: true,
      position: 'right',
      axisLabel: { ...rotuloEixo, formatter: (valor: number) => `${formatarDinheiro(valor)}${props.percentual ? '%' : ''}` },
      splitLine: { lineStyle: { color: GRAFICO.divisao } },
    },
    series: visivel.map(item => ({
      name: item.nome,
      type: 'line',
      data: item.dados,
      showSymbol: false,
      lineStyle: { width: 1.8, color: item.cor, type: item.tracejada ? 'dashed' : 'solid' },
      itemStyle: { color: item.cor },
      // Área suave sob a curva: dá volume sem competir com as outras linhas.
      areaStyle: item.tracejada ? undefined : { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: esmaecerCor(item.cor, visivel.length > 1 ? 0.08 : 0.16) }, { offset: 1, color: esmaecerCor(item.cor, 0) }] } },
      tooltip: { valueFormatter: valor => `${formatarDinheiro(Number(valor))}${props.percentual ? '%' : ''}` },
    })),
  } as EChartsOption, { notMerge: true })
}

onMounted(async () => {
  const [nucleo, graficos, componentes, renderizadores] = await Promise.all([import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')])
  if (!elemento.value) return
  nucleo.use([graficos.LineChart, componentes.GridComponent, componentes.TooltipComponent, renderizadores.CanvasRenderer])
  grafico = nucleo.init(elemento.value)
  graficoCompacto = grafico.getWidth() < 500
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
watch(linhas, () => {
  const restantes = oculto.value.filter(id => linhas.value.some(linha => linha.id === id))
  oculto.value = restantes.length < linhas.value.length ? restantes : []
  renderizar()
})
watch(oculto, renderizar)
onBeforeUnmount(() => { observador?.disconnect(); grafico?.dispose() })
</script>

<template>
  <figure>
    <div class="grafico-linha-controles" role="group" aria-label="Curvas visíveis">
      <button v-for="linha in linhas" :key="linha.id" type="button" :aria-pressed="!oculto.includes(linha.id)" @click="alternar(linha.id)">
        <span :style="{ color: linha.cor }" :class="{ tracejada: linha.tracejada }" aria-hidden="true" />{{ linha.nome }}
      </button>
    </div>
    <div ref="elemento" class="grafico-linha" :style="{ '--altura-grafico-linha': `${altura}px` }" role="img" aria-label="Curvas de desempenho dos experimentos" />
  </figure>
</template>

<style scoped>
.grafico-linha-controles { display: flex; flex-wrap: wrap; gap: .25rem; }
.grafico-linha-controles button { display: inline-flex; align-items: center; gap: .45rem; min-height: 2.75rem; padding: .35rem .65rem; border: 1px solid transparent; border-radius: 999px; color: var(--apagado); font-size: .8125rem; text-align: start; transition: background-color .16s, color .16s, border-color .16s; }
.grafico-linha-controles button:hover { background: var(--realce); }
.grafico-linha-controles button[aria-pressed=true] { border-color: var(--linha); background: rgb(255 255 255 / .025); }
.grafico-linha-controles button[aria-pressed=true] { color: var(--texto); }
.grafico-linha-controles button[aria-pressed=false] { text-decoration: line-through; }
.grafico-linha-controles span { width: 1rem; flex: none; border-top: 2px solid currentColor; }
.grafico-linha-controles span.tracejada { border-top-style: dashed; }
.grafico-linha { width: 100%; height: var(--altura-grafico-linha); }
</style>
