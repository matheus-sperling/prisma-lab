<script setup lang="ts">
import type { LinhaEstrategia } from '#shared/types/api'
import type { DefinicaoEstrategia } from '#shared/types/lab'
import { modeloPredefinido, ROTULOS_SERIE } from '#shared/utils/estrategia'
import { referenciasEstrategia } from '#shared/motor/indicadores'

const { estado, podeGerenciar, api, atualizar, erro } = useLab()
const toast = useToast()
const editando = ref(false)
const idEdicao = ref<string | null>(null)
const ocupado = ref(false)
const rascunho = ref<DefinicaoEstrategia>(modeloPredefinido())
const nomeEditor = useTemplateRef<HTMLInputElement>('nomeEditor')
const modelos = [
  { chave: 'rsi', rotulo: 'RSI' },
  { chave: 'ema', rotulo: 'Médias móveis' },
  { chave: 'macd', rotulo: 'MACD' },
  { chave: 'bollinger', rotulo: 'Bollinger' },
] as const
const estrategias = computed(() => estado.value?.estrategias.map(linha => ({
  ...linha,
  indicadores: [...new Set(referenciasEstrategia(linha.definicao).map(referencia => ROTULOS_SERIE[referencia.indicador]))],
})) ?? [])
const titulo = computed(() => editando.value ? (idEdicao.value ? 'Editar estratégia' : 'Nova estratégia') : 'Estratégias')

async function abrir(linha?: LinhaEstrategia) {
  await trocarVisao(() => {
    rascunho.value = linha ? structuredClone(toRaw(linha.definicao)) : modeloPredefinido()
    idEdicao.value = linha?.id ?? null
    editando.value = true
  })
  nomeEditor.value?.focus()
}

function fechar() {
  return trocarVisao(() => { editando.value = false })
}

async function salvar() {
  ocupado.value = true
  try {
    const resultado = await api<{ versao: number }>(
      `estrategias${idEdicao.value ? `/${idEdicao.value}` : ''}`,
      rascunho.value,
      idEdicao.value ? 'PUT' : 'POST',
    )
    await atualizar()
    await fechar()
    toast.add({ title: `Estratégia salva · versão ${resultado.versao}`, description: 'Experimentos existentes continuam usando sua versão original.', color: 'success' })
  } catch { /* O useLab já mostra os erros de validação da API. */ }
  finally { ocupado.value = false }
}
</script>

<template>
  <TituloPagina
    :titulo="titulo"
    :descricao="editando ? 'Defina os indicadores e combine as condições de entrada e saída com E ou OU.' : 'Consulte as regras de cada estratégia e escolha uma versão para testar.'"
  >
    <UButton v-if="!editando && podeGerenciar" icon="i-lucide-plus" @click="abrir()">Criar estratégia</UButton>
    <UButton v-else-if="editando" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="ocupado" @click="fechar">Voltar</UButton>
  </TituloPagina>

  <form v-if="editando" class="pagina-pilha" @submit.prevent="salvar">
    <section class="painel">
      <div class="painel-cabecalho"><h2>Identificação da estratégia</h2></div>
      <div class="painel-corpo estrategia-definicao">
        <fieldset class="modelos">
          <legend class="campo-rotulo">Modelos de partida</legend>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="item in modelos"
              :key="item.chave"
              type="button"
              color="neutral"
              variant="outline"
              size="xs"
              @click="rascunho = modeloPredefinido(item.chave)"
            >{{ item.rotulo }}</UButton>
          </div>
          <p class="texto-meta">Aplicar um modelo substitui os campos e as regras deste rascunho.</p>
        </fieldset>
        <div class="formulario-grade">
          <div class="formulario-grupo">
            <label for="estrategia-nome">Nome da estratégia</label>
            <input id="estrategia-nome" ref="nomeEditor" v-model="rascunho.nome" minlength="3" maxlength="90" required />
          </div>
          <div class="formulario-grupo">
            <label for="estrategia-intervalo">Intervalo das velas</label>
            <SeletorApp id="estrategia-intervalo" v-model="rascunho.intervalo" :opcoes="[{ label: '1 hora', value: '1h' }, { label: '4 horas', value: '4h' }, { label: '1 dia', value: '1d' }]" />
          </div>
        </div>
        <div class="formulario-grupo">
          <label for="estrategia-descricao-campo">Hipótese ou descrição</label>
          <textarea id="estrategia-descricao-campo" v-model="rascunho.descricao" rows="2" maxlength="600" />
        </div>
      </div>
    </section>
    <section class="estrategia-regras entrada">
      <h2><span class="regra-marca" aria-hidden="true"><UIcon name="i-lucide-arrow-up-right" /></span> Condições de entrada</h2>
      <p class="ajuda">O experimento abre uma posição quando as condições são atendidas e há caixa para o ativo.</p>
      <EditorRegras v-model="rascunho.entrada" />
    </section>
    <section class="estrategia-regras saida">
      <h2><span class="regra-marca" aria-hidden="true"><UIcon name="i-lucide-arrow-down-right" /></span> Condições de saída</h2>
      <p class="ajuda">O experimento encerra a posição quando as condições são atendidas. Saídas têm prioridade sobre entradas.</p>
      <EditorRegras v-model="rascunho.saida" />
    </section>
    <div class="secao-acoes !mt-0">
      <p class="ajuda">{{ idEdicao ? 'Salvar cria uma nova versão para os próximos testes.' : 'As regras serão avaliadas no fechamento das velas para os 40 ativos.' }}</p>
      <UButton type="button" color="neutral" variant="outline" :disabled="ocupado" @click="fechar">Cancelar</UButton>
      <UButton type="submit" :loading="ocupado" icon="i-lucide-check">Salvar estratégia</UButton>
    </div>
  </form>

  <div v-else class="pagina-pilha">
    <div v-if="!estado && erro" class="painel linha-carregando" role="status">Estratégias indisponíveis.</div>
    <EsqueletoCarregamento v-else-if="!estado" variante="cartoes" :quantidade="3" class="estrategia-grade" rotulo="Carregando estratégias…" />
    <ul v-else-if="estrategias.length" class="estrategia-grade" aria-label="Estratégias salvas">
      <li v-for="linha in estrategias" :key="linha.id" class="painel estrategia-cartao">
        <div class="estrategia-cartao-topo">
          <span class="estrategia-monograma" aria-hidden="true"><UIcon name="i-lucide-workflow" /></span>
          <div class="estrategia-meta">
            <span class="etiqueta">v{{ linha.versaoAtual }}</span>
            <span class="etiqueta">Velas de {{ linha.definicao.intervalo }}</span>
          </div>
        </div>
        <div class="estrategia-resumo">
          <h2>{{ linha.nome }}</h2>
          <p v-if="linha.descricao" class="ajuda">{{ linha.descricao }}</p>
        </div>
        <ul class="estrategia-indicadores" aria-label="Indicadores">
          <li v-for="indicador in linha.indicadores" :key="indicador" class="ficha">{{ indicador }}</li>
        </ul>
        <div class="estrategia-acoes">
          <UButton v-if="podeGerenciar" color="neutral" variant="ghost" size="sm" icon="i-lucide-sliders-horizontal" @click="abrir(linha)">Editar regras</UButton>
          <UButton
            :to="{ path: '/backtests', query: { estrategia: linha.id } }"
            color="primary"
            variant="soft"
            size="sm"
            trailing-icon="i-lucide-arrow-right"
          >{{ podeGerenciar ? 'Testar estratégia' : 'Ver testes históricos' }}</UButton>
        </div>
      </li>
    </ul>
    <section v-else class="painel estado-vazio">
      <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-workflow" /></span>
      <h2>Nenhuma estratégia salva</h2>
      <p>{{ podeGerenciar ? 'Escolha um modelo ou monte suas próprias condições para começar.' : 'As estratégias estarão disponíveis aqui após serem cadastradas.' }}</p>
    </section>
    <div v-if="estrategias.length" class="aviso">
      <UIcon name="i-lucide-git-branch" aria-hidden="true" />
      <p class="aviso-mensagem">Cada alteração gera uma versão. Os testes guardam as regras usadas no momento da criação.</p>
      <NuxtLink to="/metodologia#sinais" class="link-texto">Como os sinais são calculados <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.estrategia-definicao { display: grid; gap: 1rem; }
.modelos { display: grid; gap: .55rem; min-width: 0; padding: 0 0 .9rem; border-bottom: 1px solid var(--linha); }
.estrategia-regras { --cor-regra: var(--verde); }
.estrategia-regras.saida { --cor-regra: var(--vermelho); }
.estrategia-regras h2 { display: flex; align-items: center; gap: .55rem; margin-bottom: .35rem; }
.regra-marca { display: inline-grid; place-items: center; width: 1.75rem; height: 1.75rem; border: 1px solid color-mix(in srgb, var(--cor-regra) 35%, transparent); border-radius: .5rem; background: color-mix(in srgb, var(--cor-regra) 10%, transparent); color: var(--cor-regra); font-size: 1rem; }
.estrategia-regras > .ajuda { margin-bottom: .8rem; padding-inline-start: 2.3rem; }
.estrategia-grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: 1rem; }
.estrategia-cartao { display: flex; flex-direction: column; gap: .9rem; padding: 1.25rem var(--painel-espaco) 1rem; }
.estrategia-cartao-topo { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.estrategia-monograma {
  display: inline-grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 1px solid var(--destaque-linha);
  border-radius: .75rem;
  background: radial-gradient(circle at 30% 20%, rgb(var(--destaque-rgb) / .2), transparent 70%), var(--painel-elevado);
  color: var(--destaque);
  font-size: 1.125rem;
  font-weight: 620;
}
.estrategia-meta { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .35rem; }
.estrategia-resumo { min-width: 0; overflow-wrap: anywhere; }
.estrategia-resumo h2 { font-size: 1.0625rem; }
.estrategia-resumo p { margin-top: .35rem; }
.estrategia-indicadores { display: flex; flex-wrap: wrap; gap: .4rem; }
.estrategia-indicadores .ficha { font-family: var(--fonte-sans); color: var(--texto); }
.estrategia-acoes { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .45rem; margin-top: auto; padding-top: .85rem; border-top: 1px solid var(--linha-suave); }
</style>
