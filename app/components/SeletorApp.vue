<script setup lang="ts" generic="T extends string | number">
// Lista de opções com a cara do site, no lugar do <select> nativo (cuja lista aberta
// é desenhada pelo sistema operacional e não aceita o tema). Teclado e leitor de tela
// vêm do USelect. O Reka não aceita valor vazio num item, então '' vira uma chave interna.
export interface OpcaoSeletor<V> { label: string; value: V }

const props = defineProps<{
  opcoes: OpcaoSeletor<T>[]
  id?: string
  desabilitado?: boolean
  obrigatorio?: boolean
  rotuloAria?: string
}>()
const model = defineModel<T>({ required: true })

// Sem trava de rolagem: ela esconde a barra do body e o fundo fixo (canvas) ganha a largura
// dela por um instante, esticando e voltando — o "piscar" ao abrir e fechar a lista.
const conteudo = { bodyLock: false }

const VAZIO = '__vazio__'
const paraInterno = (valor: T): string | number => (valor === '' ? VAZIO : valor)
const itens = computed<{ label: string; value: string | number }[]>(() => props.opcoes.map(opcao => ({ label: opcao.label, value: paraInterno(opcao.value) })))
const interno = computed<string | number>({
  get: () => paraInterno(model.value),
  set: (valor: string | number) => { model.value = (valor === VAZIO ? '' : valor) as T },
})
</script>

<template>
  <USelect
    :id="id"
    v-model="interno"
    :items="itens"
    :disabled="desabilitado"
    :required="obrigatorio"
    :aria-label="rotuloAria"
    :content="conteudo"
    variant="none"
    trailing-icon="i-lucide-chevron-down"
    class="app-seletor"
  />
</template>
