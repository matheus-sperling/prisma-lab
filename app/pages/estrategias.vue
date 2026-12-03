<script setup lang="ts">
import type { StrategyRow } from '#shared/types/api'
import type { StrategyDefinition } from '#shared/types/lab'
import { createPresetStrategy, SERIES_LABELS } from '#shared/utils/strategy'
import { getStrategySeries } from '#shared/engine/indicators'

const { state, canManage, api, refresh, error } = useLab()
const toast = useToast()
const isEditing = ref(false)
const editingId = ref<string | null>(null)
const isBusy = ref(false)
const draft = ref<StrategyDefinition>(createPresetStrategy())
const editorName = useTemplateRef<HTMLInputElement>('editorName')
const modelos = [
  { key: 'rsi', label: 'RSI' },
  { key: 'ema', label: 'Médias móveis' },
  { key: 'macd', label: 'MACD' },
  { key: 'bollinger', label: 'Bollinger' },
] as const
const strategies = computed(() => state.value?.strategies.map(row => ({
  ...row,
  indicadores: [...new Set(getStrategySeries(row.definition).map(benchmark => SERIES_LABELS[benchmark.series]))],
})) ?? [])
const title = computed(() => isEditing.value ? (editingId.value ? 'Editar estratégia' : 'Nova estratégia') : 'Estratégias')

async function open(row?: StrategyRow) {
  await switchView(() => {
    draft.value = row ? structuredClone(toRaw(row.definition)) : createPresetStrategy()
    editingId.value = row?.id ?? null
    isEditing.value = true
  })
  editorName.value?.focus()
}

function close() {
  return switchView(() => { isEditing.value = false })
}

async function save() {
  isBusy.value = true
  try {
    const result = await api<{ version: number }>(
      `strategies${editingId.value ? `/${editingId.value}` : ''}`,
      draft.value,
      editingId.value ? 'PUT' : 'POST',
    )
    await refresh()
    await close()
    toast.add({ title: `Estratégia salva · versão ${result.version}`, description: 'Experimentos existentes continuam usando sua versão original.', color: 'success' })
  } catch { /* O useLab já mostra os erros de validação da API. */ }
  finally { isBusy.value = false }
}
</script>

<template>
  <PageTitle
    :title="title"
    :description="isEditing ? 'Defina os indicadores e combine as condições de entrada e saída com E ou OU.' : 'Consulte as regras de cada estratégia e escolha uma versão para testar.'">
    <UButton v-if="!isEditing && canManage" icon="i-lucide-plus" @click="open()">Criar estratégia</UButton>
    <UButton v-else-if="isEditing" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="isBusy" @click="close">Voltar</UButton>
  </PageTitle>

  <form v-if="isEditing" class="page-stack" @submit.prevent="save">
    <section class="panel">
      <div class="panel-header"><h2>Identificação da estratégia</h2></div>
      <div class="panel-body strategy-definition">
        <fieldset class="presets">
          <legend class="field-label">Modelos de partida</legend>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="item in modelos"
              :key="item.key"
              type="button"
              color="neutral"
              variant="outline"
              size="xs"
              @click="draft = createPresetStrategy(item.key)">{{ item.label }}</UButton>
          </div>
          <p class="meta-text">Aplicar um model substitui os campos e as regras deste rascunho.</p>
        </fieldset>
        <div class="form-grid">
          <div class="form-group">
            <label for="strategy-name">Nome da estratégia</label>
            <input id="strategy-name" ref="editorName" v-model="draft.name" minlength="3" maxlength="90" required />
          </div>
          <div class="form-group">
            <label for="strategy-interval">Intervalo das velas</label>
            <AppSelect id="strategy-interval" v-model="draft.interval" :options="[{ label: '1 hora', value: '1h' }, { label: '4 horas', value: '4h' }, { label: '1 dia', value: '1d' }]" />
          </div>
        </div>
        <div class="form-group">
          <label for="strategy-description-field">Hipótese ou descrição</label>
          <textarea id="strategy-description-field" v-model="draft.description" rows="2" maxlength="600" />
        </div>
      </div>
    </section>
    <section class="strategy-rules entry">
      <h2><span class="rule-mark" aria-hidden="true"><UIcon name="i-lucide-arrow-up-right" /></span> Condições de entrada</h2>
      <p class="help">O experimento abre uma posição quando as condições são atendidas e há caixa para o ativo.</p>
      <RuleEditor v-model="draft.entry" />
    </section>
    <section class="strategy-rules exit">
      <h2><span class="rule-mark" aria-hidden="true"><UIcon name="i-lucide-arrow-down-right" /></span> Condições de saída</h2>
      <p class="help">O experimento encerra a posição quando as condições são atendidas. Saídas têm prioridade sobre entradas.</p>
      <RuleEditor v-model="draft.exit" />
    </section>
    <div class="section-actions !mt-0">
      <p class="help">{{ editingId ? 'Salvar cria uma nova versão para os próximos testes.' : 'As regras serão avaliadas no fechamento das velas para os 40 ativos.' }}</p>
      <UButton type="button" color="neutral" variant="outline" :disabled="isBusy" @click="close">Cancelar</UButton>
      <UButton type="submit" :loading="isBusy" icon="i-lucide-check">Salvar estratégia</UButton>
    </div>
  </form>

  <div v-else class="page-stack">
    <div v-if="!state && error" class="panel loading-line" role="status">Estratégias indisponíveis.</div>
    <LoadingSkeleton v-else-if="!state" variant="cards" :quantity="3" class="strategy-grid" label="Carregando estratégias…" />
    <ul v-else-if="strategies.length" class="strategy-grid" aria-label="Estratégias salvas">
      <li v-for="row in strategies" :key="row.id" class="panel strategy-card">
        <div class="strategy-card-top">
          <span class="strategy-monogram" aria-hidden="true"><UIcon name="i-lucide-workflow" /></span>
          <div class="strategy-meta">
            <span class="tag">v{{ row.currentVersion }}</span>
            <span class="tag">Velas de {{ row.definition.interval }}</span>
          </div>
        </div>
        <div class="strategy-summary">
          <h2>{{ row.name }}</h2>
          <p v-if="row.description" class="help">{{ row.description }}</p>
        </div>
        <ul class="strategy-indicators" aria-label="Indicadores">
          <li v-for="series in row.indicadores" :key="series" class="card-sheet">{{ series }}</li>
        </ul>
        <div class="strategy-actions">
          <UButton v-if="canManage" color="neutral" variant="ghost" size="sm" icon="i-lucide-sliders-horizontal" @click="open(row)">Editar regras</UButton>
          <UButton
            :to="{ path: '/backtests', query: { strategy: row.id } }"
            color="primary"
            variant="soft"
            size="sm"
            trailing-icon="i-lucide-arrow-right">{{ canManage ? 'Testar estratégia' : 'Ver testes históricos' }}</UButton>
        </div>
      </li>
    </ul>
    <section v-else class="panel empty-state">
      <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-workflow" /></span>
      <h2>Nenhuma estratégia salva</h2>
      <p>{{ canManage ? 'Escolha um model ou monte suas próprias condições para começar.' : 'As estratégias estarão disponíveis aqui após serem cadastradas.' }}</p>
    </section>
    <div v-if="strategies.length" class="notice">
      <UIcon name="i-lucide-git-branch" aria-hidden="true" />
      <p class="notice-message">Cada alteração gera uma versão. Os testes guardam as regras usadas no momento da criação.</p>
      <NuxtLink to="/metodologia#sinais" class="text-link">Como os sinais são calculados <UIcon name="i-lucide-arrow-up-right" aria-hidden="true" /></NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.strategy-definition { display: grid; gap: 1rem; }
.presets { display: grid; gap: .55rem; min-width: 0; padding: 0 0 .9rem; border-bottom: 1px solid var(--line); }
.strategy-rules { --rule-color: var(--green); }
.strategy-rules.exit { --rule-color: var(--red); }
.strategy-rules h2 { display: flex; align-items: center; gap: .55rem; margin-bottom: .35rem; }
.rule-mark { display: inline-grid; place-items: center; width: 1.75rem; height: 1.75rem; border: 1px solid color-mix(in srgb, var(--rule-color) 35%, transparent); border-radius: .5rem; background: color-mix(in srgb, var(--rule-color) 10%, transparent); color: var(--rule-color); font-size: 1rem; }
.strategy-rules > .help { margin-bottom: .8rem; padding-inline-start: 2.3rem; }
.strategy-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: 1rem; }
.strategy-card { display: flex; flex-direction: column; gap: .9rem; padding: 1.25rem var(--panel-gap) 1rem; }
.strategy-card-top { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.strategy-monogram {
  display: inline-grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 1px solid var(--accent-line);
  border-radius: .75rem;
  background: radial-gradient(circle at 30% 20%, rgb(var(--accent-rgb) / .2), transparent 70%), var(--elevated-panel);
  color: var(--accent);
  font-size: 1.125rem;
  font-weight: 620;
}
.strategy-meta { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .35rem; }
.strategy-summary { min-width: 0; overflow-wrap: anywhere; }
.strategy-summary h2 { font-size: 1.0625rem; }
.strategy-summary p { margin-top: .35rem; }
.strategy-indicators { display: flex; flex-wrap: wrap; gap: .4rem; }
.strategy-indicators .card-sheet { font-family: var(--font-sans); color: var(--text); }
.strategy-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .45rem; margin-top: auto; padding-top: .85rem; border-top: 1px solid var(--soft-line); }
</style>
