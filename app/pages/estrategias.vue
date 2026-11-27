<script setup lang="ts">
import type { StrategyRow } from '#shared/types/api'
import type { StrategyDefinition } from '#shared/types/lab'
import { preset, SERIES_LABELS } from '#shared/utils/strategy'
import { strategyReferences } from '#shared/engine/indicators'

const { state, isAdmin, api, refresh, error } = useLab()
const toast = useToast()
const editing = ref(false)
const editingId = ref<string | null>(null)
const busy = ref(false)
const draft = ref<StrategyDefinition>(preset())
const editorName = useTemplateRef<HTMLInputElement>('editorName')
const presets = [
  { key: 'rsi', label: 'RSI' },
  { key: 'ema', label: 'Médias móveis' },
  { key: 'macd', label: 'MACD' },
  { key: 'bollinger', label: 'Bollinger' },
] as const
const strategies = computed(() => state.value?.strategies.map(row => ({
  ...row,
  indicators: [...new Set(strategyReferences(row.definition).map(reference => SERIES_LABELS[reference.series]))],
})) ?? [])
const heading = computed(() => editing.value ? (editingId.value ? 'Editar estratégia' : 'Nova estratégia') : 'Estratégias')

async function open(row?: StrategyRow) {
  draft.value = row ? structuredClone(toRaw(row.definition)) : preset()
  editingId.value = row?.id ?? null
  editing.value = true
  await nextTick()
  editorName.value?.focus()
}

async function save() {
  busy.value = true
  try {
    const result = await api<{ version: number }>(
      `strategies${editingId.value ? `/${editingId.value}` : ''}`,
      draft.value,
      editingId.value ? 'PUT' : 'POST',
    )
    await refresh()
    editing.value = false
    toast.add({ title: `Estratégia salva · versão ${result.version}`, description: 'Experimentos existentes continuam usando sua versão original.', color: 'success' })
  } catch { /* The API helper reports validation errors. */ }
  finally { busy.value = false }
}
</script>

<template>
  <PageHeading
    :title="heading"
    :description="editing ? 'Defina os indicadores e combine as condições de entrada e saída com E ou OU.' : 'Consulte as regras de cada estratégia e escolha uma versão para testar.'"
  >
    <UButton v-if="!editing && isAdmin" icon="i-lucide-plus" @click="open()">Criar estratégia</UButton>
    <UButton v-else-if="editing" color="neutral" variant="outline" icon="i-lucide-arrow-left" :disabled="busy" @click="editing = false">Voltar</UButton>
  </PageHeading>

  <form v-if="editing" class="page-stack" @submit.prevent="save">
    <section class="panel">
      <div class="panel-header"><h2>Identificação da estratégia</h2></div>
      <div class="panel-body strategy-definition">
        <fieldset class="presets">
          <legend class="field-label">Modelos de partida</legend>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="item in presets"
              :key="item.key"
              type="button"
              color="neutral"
              variant="outline"
              size="xs"
              @click="draft = preset(item.key)"
            >{{ item.label }}</UButton>
          </div>
          <p class="meta-text">Aplicar um modelo substitui os campos e as regras deste rascunho.</p>
        </fieldset>
        <div class="form-grid">
          <div class="form-group">
            <label for="strategy-name">Nome da estratégia</label>
            <input id="strategy-name" ref="editorName" v-model="draft.name" minlength="3" maxlength="90" required />
          </div>
          <div class="form-group">
            <label for="strategy-interval">Intervalo das velas</label>
            <select id="strategy-interval" v-model="draft.interval">
              <option value="1h">1 hora</option>
              <option value="4h">4 horas</option>
              <option value="1d">1 dia</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label for="strategy-description">Hipótese ou descrição</label>
          <textarea id="strategy-description" v-model="draft.description" rows="2" maxlength="600" />
        </div>
      </div>
    </section>
    <section class="strategy-rules">
      <h2><UIcon name="i-lucide-arrow-up-right" class="positive" aria-hidden="true" /> Condições de entrada</h2>
      <p class="helper">O experimento abre uma posição quando as condições são atendidas e há caixa para o ativo.</p>
      <RuleBuilder v-model="draft.entry" />
    </section>
    <section class="strategy-rules">
      <h2><UIcon name="i-lucide-arrow-down-right" class="negative" aria-hidden="true" /> Condições de saída</h2>
      <p class="helper">O experimento encerra a posição quando as condições são atendidas. Saídas têm prioridade sobre entradas.</p>
      <RuleBuilder v-model="draft.exit" />
    </section>
    <div class="section-actions !mt-0">
      <p class="helper">{{ editingId ? 'Salvar cria uma nova versão para os próximos testes.' : 'As regras serão avaliadas no fechamento das velas para os 40 ativos.' }}</p>
      <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="editing = false">Cancelar</UButton>
      <UButton type="submit" :loading="busy" icon="i-lucide-check">Salvar estratégia</UButton>
    </div>
  </form>

  <div v-else class="page-stack">
    <div v-if="!state" class="panel loading-line" role="status">{{ error ? 'Estratégias indisponíveis.' : 'Carregando estratégias…' }}</div>
    <ul v-else-if="strategies.length" class="panel strategy-list" aria-label="Estratégias salvas">
      <li v-for="row in strategies" :key="row.id" class="strategy-list-item">
        <div class="strategy-summary">
          <h2>{{ row.name }}</h2>
          <p v-if="row.description" class="helper">{{ row.description }}</p>
          <ul class="strategy-indicators" aria-label="Indicadores">
            <li v-for="indicator in row.indicators" :key="indicator" class="tag">{{ indicator }}</li>
          </ul>
        </div>
        <div class="strategy-version">
          <span>Versão {{ row.currentVersion }}</span>
          <span>Velas de {{ row.definition.interval }}</span>
        </div>
        <div class="strategy-actions">
          <UButton v-if="isAdmin" color="neutral" variant="ghost" size="sm" icon="i-lucide-sliders-horizontal" @click="open(row)">Editar regras</UButton>
          <UButton
            :to="{ path: '/backtests', query: { strategy: row.id } }"
            color="primary"
            variant="soft"
            size="sm"
            trailing-icon="i-lucide-arrow-right"
          >{{ isAdmin ? 'Testar estratégia' : 'Ver testes históricos' }}</UButton>
        </div>
      </li>
    </ul>
    <section v-else class="panel empty-state">
      <span class="empty-icon" aria-hidden="true"><UIcon name="i-lucide-workflow" /></span>
      <h2>Nenhuma estratégia salva</h2>
      <p>{{ isAdmin ? 'Escolha um modelo ou monte suas próprias condições para começar.' : 'As estratégias estarão disponíveis aqui após serem cadastradas.' }}</p>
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
.strategy-rules h2 { display: flex; align-items: center; gap: .4rem; margin-bottom: .35rem; }
.strategy-rules > .helper { margin-bottom: .7rem; }
.strategy-list-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(6rem, .23fr) auto;
  align-items: center;
  gap: .9rem 1.25rem;
  padding: 1.15rem var(--panel-padding);
}
.strategy-list-item + .strategy-list-item { border-top: 1px solid var(--line); }
.strategy-summary { min-width: 0; overflow-wrap: anywhere; }
.strategy-summary p { margin-top: .35rem; }
.strategy-indicators, .strategy-actions { display: flex; flex-wrap: wrap; gap: .45rem; }
.strategy-indicators { margin-top: .65rem; }
.strategy-version { display: grid; gap: .2rem; color: var(--muted); font-size: .8125rem; }
.strategy-actions { justify-content: flex-end; }
@media (max-width: 76rem) {
  .strategy-list-item { grid-template-columns: minmax(0, 1fr) auto; }
  .strategy-actions { grid-column: 1 / -1; justify-content: flex-start; }
}
@media (max-width: 35rem) {
  .strategy-list-item { grid-template-columns: minmax(0, 1fr); }
  .strategy-version { display: flex; flex-wrap: wrap; gap: .4rem .85rem; }
}
</style>
