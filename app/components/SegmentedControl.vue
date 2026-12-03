<script setup lang="ts" generic="T extends string">
// Controle segmentado (Comprar/Vender, E/OU, intervalo do gráfico): um indicador desliza até a
// opção escolhida, mudando de cor no caminho. Antes de medir (HTML do servidor) o fundo fica no
// próprio botão; depois o indicador assume.
export interface SegmentOption<V extends string> {
  value: V
  label: string
  icon?: string
  tone?: 'accent' | 'green' | 'red'
}

const props = defineProps<{ options: readonly SegmentOption<T>[]; label: string; block?: boolean }>()
const model = defineModel<T>({ required: true })

const root = useTemplateRef<HTMLElement>('root')
const ready = ref(false)
const indicator = ref({ x: 0, y: 0, width: 0, height: 0 })
const activeTone = computed(() => props.options.find(option => option.value === model.value)?.tone)

function measure() {
  const element = root.value
  const index = props.options.findIndex(option => option.value === model.value)
  const button = element?.querySelectorAll<HTMLElement>(':scope > button')[index]
  if (!button) return
  indicator.value = { x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight }
  // Primeira posição sem transição: o indicador só começa a deslizar a partir da próxima troca.
  if (!ready.value) requestAnimationFrame(() => { ready.value = true })
}

let observer: ResizeObserver | undefined
onMounted(() => {
  measure()
  observer = new ResizeObserver(() => measure())
  if (root.value) observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch([model, () => props.options], () => nextTick(measure))
</script>

<template>
  <div
    ref="root"
    class="segmented-control"
    :class="{ 'as-block': block }"
    :style="block ? { '--segments': options.length } : undefined"
    :data-ready="ready || undefined"
    :data-tone="activeTone"
    role="group"
    :aria-label="label">
    <span
      class="segment-indicator"
      aria-hidden="true"
      :style="{ width: `${indicator.width}px`, height: `${indicator.height}px`, transform: `translate(${indicator.x}px, ${indicator.y}px)` }" />
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :data-tone="option.tone"
      :aria-pressed="model === option.value"
      @click="model = option.value">
      <UIcon v-if="option.icon" :name="option.icon" aria-hidden="true" />
      {{ option.label }}
    </button>
  </div>
</template>
