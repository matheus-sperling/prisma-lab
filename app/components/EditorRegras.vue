<script setup lang="ts">
import type { GrupoRegras, OperandoSerie, Operador } from '#shared/types/lab'
import { condicao, grupo, ROTULOS_OPERADOR } from '#shared/utils/estrategia'

const opcoesOperador = (Object.entries(ROTULOS_OPERADOR) as [Operador, string][]).map(([valor, rotulo]) => ({ label: rotulo, value: valor }))

const opcoesLogica = [{ value: 'E', label: 'Todas (E)' }, { value: 'OU', label: 'Qualquer (OU)' }] as const

const modelo = defineModel<GrupoRegras>({ required: true })
withDefaults(defineProps<{ profundidade?: number; podeRemover?: boolean }>(), { profundidade: 0 })
defineEmits<{ remover: [] }>()
</script>

<template>
  <div class="regra-grupo" :class="{ 'regra-aninhada': profundidade }" :data-superficie="profundidade ? undefined : ''">
    <div class="regra-cabecalho">
      <div class="regra-logica">
        <span class="ajuda">{{ profundidade ? 'Neste grupo, atender' : 'Atender' }}</span>
        <ControleSegmentos v-model="modelo.logica" :opcoes="opcoesLogica" rotulo="Combinação de condições" />
      </div>
      <button v-if="profundidade" type="button" class="botao-icone" :disabled="!podeRemover" aria-label="Remover grupo" title="Remover grupo" @click="$emit('remover')">
        <UIcon name="i-lucide-x" aria-hidden="true" />
      </button>
    </div>
    <ul class="regra-itens">
      <li v-for="(no, indice) in modelo.filhos" :key="indice">
        <div v-if="no.tipo === 'condicao'" class="condicao-linha">
          <p class="condicao-titulo" aria-hidden="true">Condição {{ indice + 1 }}</p>
          <EditorOperando :model-value="no.esquerda" rotulo="Indicador à esquerda" @update:model-value="no.esquerda = $event as OperandoSerie" />
          <label class="formulario-grupo">
            Operador
            <SeletorApp v-model="no.operador" :opcoes="opcoesOperador" />
          </label>
          <EditorOperando v-model="no.direita" permitir-constante rotulo="Valor ou indicador à direita" />
          <button type="button" class="botao-icone remover-condicao" :disabled="modelo.filhos.length < 2" aria-label="Remover condição" title="Remover condição" @click="modelo.filhos.splice(indice, 1)">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
        </div>
        <EditorRegras
          v-else
          :model-value="no"
          :profundidade="profundidade + 1"
          :pode-remover="modelo.filhos.length > 1"
          @update:model-value="modelo.filhos[indice] = $event"
          @remover="modelo.filhos.splice(indice, 1)"
        />
      </li>
    </ul>
    <div class="regra-acoes">
      <UButton type="button" size="xs" color="neutral" variant="ghost" icon="i-lucide-plus" :disabled="modelo.filhos.length >= 16" @click="modelo.filhos.push(condicao())">Adicionar condição</UButton>
      <UButton v-if="profundidade < 3" type="button" size="xs" color="neutral" variant="ghost" icon="i-lucide-braces" :disabled="modelo.filhos.length >= 16" @click="modelo.filhos.push(grupo('E', [condicao()]))">Adicionar grupo</UButton>
    </div>
  </div>
</template>

<style scoped>
.regra-grupo { container-type: inline-size; min-width: 0; padding: 1rem var(--painel-espaco); border: 1px solid var(--linha); border-radius: var(--raio); background: color-mix(in srgb, var(--painel) 95%, transparent); }
/* Grupo aninhado: contorno tracejado, para ler como "subconjunto" e não como outro painel. */
.regra-aninhada { padding: .65rem .75rem; border-style: dashed; border-color: var(--linha-controle); border-radius: .625rem; background: rgb(255 255 255 / .015); }
.regra-cabecalho, .regra-logica, .regra-acoes { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .6rem; }
.regra-cabecalho { justify-content: space-between; margin-bottom: .75rem; }
.regra-itens { display: grid; gap: .7rem; }
.condicao-linha { display: grid; grid-template-columns: minmax(0, 1fr) minmax(8rem, .65fr) minmax(0, 1fr) auto; align-items: start; gap: .65rem .85rem; padding-block: .75rem; border-top: 1px solid var(--linha-suave); }
.condicao-linha > label { margin: 0; }
.condicao-linha > label :deep(.app-seletor) { margin-top: .4rem; }
.remover-condicao { margin-top: 1.75rem; }
.regra-acoes { margin-top: .5rem; }
.condicao-titulo { display: none; }
/* Estreito: cada condição vira um bloco com título e o "x" de remover no canto, em vez de solto
   ao lado do primeiro campo. */
@container (max-width: 42rem) {
  .condicao-linha { position: relative; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
  .condicao-titulo { display: flex; align-items: center; min-height: 2.75rem; margin-block: -.5rem -.35rem; color: var(--apagado); font-size: .6875rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
  .remover-condicao { position: absolute; top: .25rem; inset-inline-end: -.6rem; margin-top: 0; }
  .regra-acoes :deep(button) { min-height: 2.75rem; }
}
@container (max-width: 15.5rem) {
  .regra-logica .controle-segmentos { flex-wrap: wrap; }
}
</style>
