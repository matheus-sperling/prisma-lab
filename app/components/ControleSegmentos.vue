<script setup lang="ts" generic="T extends string">
// Controle segmentado (Comprar/Vender, E/OU, intervalo do gráfico): um indicador desliza até a
// opção escolhida, mudando de cor no caminho. Antes de medir (HTML do servidor) o fundo fica no
// próprio botão; depois o indicador assume.
export interface OpcaoSegmento<V extends string> {
  value: V
  label: string
  icon?: string
  tom?: 'destaque' | 'verde' | 'vermelho'
}

const props = defineProps<{ opcoes: readonly OpcaoSegmento<T>[]; rotulo: string; bloco?: boolean }>()
const model = defineModel<T>({ required: true })

const raiz = useTemplateRef<HTMLElement>('raiz')
const pronto = ref(false)
const indicador = ref({ x: 0, y: 0, width: 0, height: 0 })
const tomAtivo = computed(() => props.opcoes.find(opcao => opcao.value === model.value)?.tom)

function medir() {
  const elemento = raiz.value
  const indice = props.opcoes.findIndex(opcao => opcao.value === model.value)
  const botao = elemento?.querySelectorAll<HTMLElement>(':scope > button')[indice]
  if (!botao) return
  indicador.value = { x: botao.offsetLeft, y: botao.offsetTop, width: botao.offsetWidth, height: botao.offsetHeight }
  // Primeira posição sem transição: o indicador só começa a deslizar a partir da próxima troca.
  if (!pronto.value) requestAnimationFrame(() => { pronto.value = true })
}

let observador: ResizeObserver | undefined
onMounted(() => {
  medir()
  observador = new ResizeObserver(() => medir())
  if (raiz.value) observador.observe(raiz.value)
})
onBeforeUnmount(() => observador?.disconnect())
watch([model, () => props.opcoes], () => nextTick(medir))
</script>

<template>
  <div
    ref="raiz"
    class="controle-segmentos"
    :class="{ 'em-bloco': bloco }"
    :style="bloco ? { '--segmentos': opcoes.length } : undefined"
    :data-pronto="pronto || undefined"
    :data-tom="tomAtivo"
    role="group"
    :aria-label="rotulo"
  >
    <span
      class="segmento-indicador"
      aria-hidden="true"
      :style="{ width: `${indicador.width}px`, height: `${indicador.height}px`, transform: `translate(${indicador.x}px, ${indicador.y}px)` }"
    />
    <button
      v-for="opcao in opcoes"
      :key="opcao.value"
      type="button"
      :data-tom="opcao.tom"
      :aria-pressed="model === opcao.value"
      @click="model = opcao.value"
    >
      <UIcon v-if="opcao.icon" :name="opcao.icon" aria-hidden="true" />
      {{ opcao.label }}
    </button>
  </div>
</template>
