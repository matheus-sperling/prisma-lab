<script setup lang="ts" generic="T extends string | number">
// Lista de opções com a cara do site, no lugar do <select> nativo (cuja lista aberta
// é desenhada pelo sistema operacional e não aceita o tema). Teclado e leitor de tela
// vêm do USelect. O Reka não aceita valor vazio num item, então '' vira uma chave interna.
export interface AppSelectOption<V> { label: string; value: V }

const props = defineProps<{
  options: AppSelectOption<T>[]
  id?: string
  disabled?: boolean
  required?: boolean
  ariaLabel?: string
}>()
const model = defineModel<T>({ required: true })

// Sem trava de rolagem: ela esconde a barra do body e o fundo fixo (canvas) ganha a largura
// dela por um instante, esticando e voltando — o "piscar" ao abrir e fechar a lista.
const content = { bodyLock: false }

const EMPTY = '__vazio__'
const toInner = (value: T): string | number => (value === '' ? EMPTY : value)
const items = computed<{ label: string; value: string | number }[]>(() => props.options.map(option => ({ label: option.label, value: toInner(option.value) })))
const inner = computed<string | number>({
  get: () => toInner(model.value),
  set: (value: string | number) => { model.value = (value === EMPTY ? '' : value) as T },
})
</script>

<template>
  <USelect
    :id="id"
    v-model="inner"
    :items="items"
    :disabled="disabled"
    :required="required"
    :aria-label="ariaLabel"
    :content="content"
    variant="none"
    trailing-icon="i-lucide-chevron-down"
    class="app-select"
  />
</template>
