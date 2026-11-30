<script setup lang="ts">
import type { Ordem } from '#shared/types/api'
import { formatarDataHora, formatarDinheiro, formatarPreco } from '../utils/formatar'

const props = defineProps<{ limite?: number; idExperimento?: string; simbolo?: string }>()
const { estado, erro } = useLab()
const inspecionado = ref<Ordem | null>(null)
const conteudoDetalhe = useFocoDialogo(() => Boolean(inspecionado.value))
const linhas = computed(() => estado.value?.ordens.filter(linha =>
  (!props.idExperimento || linha.idExperimento === props.idExperimento) && (!props.simbolo || linha.simbolo === props.simbolo),
).slice(0, props.limite ?? 200) ?? [])
const nome = (id: string) => estado.value?.experimentos.find(linha => linha.experimento.id === id)?.experimento.nome ?? 'Experimento'
const parDeAtivos = (par: string) => par.replace('USDT', ' / USDT')
const rotuloLado = (lado: Ordem['lado']) => lado === 'BUY' ? 'Compra' : 'Venda'
</script>

<template>
  <div v-if="!estado && erro" class="linha-carregando" role="status">Histórico de ordens indisponível.</div>
  <EsqueletoCarregamento v-else-if="!estado" rotulo="Carregando histórico de ordens…" :quantidade="Math.min(limite ?? 4, 4)" />
  <div v-else-if="!linhas.length" class="estado-vazio">
    <span class="vazio-icone" aria-hidden="true"><UIcon name="i-lucide-arrow-left-right" /></span>
    <h3>{{ idExperimento || simbolo ? 'Nenhuma ordem neste filtro' : 'Ainda não há ordens demo' }}</h3>
    <p>{{ idExperimento || simbolo ? 'As ordens correspondentes aparecerão aqui assim que forem registradas.' : 'As ordens e execuções aparecerão aqui quando os experimentos enviarem operações à Binance Demo.' }}</p>
  </div>
  <div v-else class="tabela-envoltorio">
    <table class="tabela-dados tabela-responsiva" role="table" aria-label="Ordens demo">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">Ativo / experimento</th>
          <th scope="col" role="columnheader">Operação</th>
          <th scope="col" role="columnheader" class="alinhar-direita">Preço (USDT)</th>
          <th scope="col" role="columnheader" class="alinhar-direita">Quantidade</th>
          <th scope="col" role="columnheader">Status</th>
          <th scope="col" role="columnheader">Horário</th>
          <th scope="col" role="columnheader"><span class="sr-only">Detalhes</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr v-for="ordem in linhas" :key="ordem.id" role="row">
          <td role="cell" class="tabela-identidade">
            <div class="tabela-moeda">
              <AvatarMoeda :ativo="ordem.simbolo.replace('USDT', '')" pequeno />
              <div class="tabela-nome">
                <strong>{{ parDeAtivos(ordem.simbolo) }}</strong>
                <small>{{ nome(ordem.idExperimento) }}<span v-if="ordem.origem === 'MANUAL'"> · manual</span></small>
              </div>
            </div>
          </td>
          <td role="cell" class="celula-desktop" data-rotulo="Operação">
            <span class="ordem-direcao" :class="ordem.lado === 'BUY' ? 'positivo' : 'negativo'">
              <UIcon :name="ordem.lado === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
              {{ rotuloLado(ordem.lado) }}
            </span>
          </td>
          <td role="cell" class="alinhar-direita celula-principal" data-rotulo="Preço (USDT)">
            {{ Number(ordem.quantidadeExecutada) > 0 ? formatarPreco(Number(ordem.valorExecutado) / Number(ordem.quantidadeExecutada)) : '—' }}
            <span class="so-celular ordem-direcao" :class="ordem.lado === 'BUY' ? 'positivo' : 'negativo'">
              <UIcon :name="ordem.lado === 'BUY' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'" aria-hidden="true" />
              {{ rotuloLado(ordem.lado) }}
            </span>
          </td>
          <td role="cell" class="alinhar-direita" data-rotulo="Qtd.">{{ Number(ordem.quantidadeExecutada) > 0 ? formatarDinheiro(ordem.quantidadeExecutada, 6) : '—' }}</td>
          <td role="cell"><SeloStatus :situacao="ordem.status" /></td>
          <td role="cell" class="suave">{{ formatarDataHora(ordem.criadoEm) }}</td>
          <td role="cell" class="tabela-acao alinhar-direita">
            <button type="button" class="link-texto ordem-detalhe" data-pressao="sobreposto" @click="inspecionado = ordem"><span class="ordem-detalhe-rotulo">Ver motivo</span><UIcon name="i-lucide-chevron-right" class="ordem-detalhe-icone" aria-hidden="true" /></button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <UModal
    :open="Boolean(inspecionado)"
    :title="inspecionado ? `${rotuloLado(inspecionado.lado)} de ${parDeAtivos(inspecionado.simbolo)}` : undefined"
    :description="inspecionado?.motivo"
    :content="conteudoDetalhe"
    @update:open="!$event && (inspecionado = null)"
  >
    <template #body>
      <template v-if="inspecionado">
        <dl class="detalhe-lista">
          <div class="detalhe-linha"><dt>Experimento</dt><dd>{{ nome(inspecionado.idExperimento) }}</dd></div>
          <div class="detalhe-linha"><dt>Status da ordem</dt><dd><SeloStatus :situacao="inspecionado.status" /></dd></div>
          <div class="detalhe-linha"><dt>Horário</dt><dd>{{ formatarDataHora(inspecionado.criadoEm) }}</dd></div>
        </dl>
        <p v-if="inspecionado.ultimoErro" class="info-compacta aviso-erro mt-3" role="status">{{ inspecionado.ultimoErro }}</p>
      </template>
    </template>
  </UModal>
</template>

<style scoped>
.ordem-direcao { display: inline-flex; align-items: center; gap: .3rem; }
.ordem-direcao .iconify { flex: none; }
/* Na lista do celular, a operação fica embaixo do preço, à direita. */
.ordem-direcao.so-celular { display: none; }
@container (max-width: 42rem) {
  .ordem-direcao.so-celular { display: flex; justify-content: flex-end; margin-top: .15rem; font-family: var(--fonte-sans); font-size: .8125rem; }
  /* A linha inteira abre o motivo; a seta à direita indica o toque. */
  .tabela-responsiva tbody tr { position: relative; padding-inline-end: 2.5rem; }
  .tabela-responsiva td.tabela-acao { display: contents; }
  .ordem-detalhe { position: absolute; inset: 0; z-index: 1; width: 100%; min-height: 0; justify-content: flex-end; padding-inline-end: .75rem; border-radius: 0; color: var(--apagado); }
  .ordem-detalhe:hover { background: var(--realce); color: var(--texto); text-decoration: none; }
  .ordem-detalhe:focus-visible { outline-offset: -2px; }
  .ordem-detalhe-rotulo { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
.ordem-detalhe-icone { display: none; }
@container (max-width: 42rem) {
  .ordem-detalhe-icone { display: block; font-size: 1.125rem; }
}
</style>
