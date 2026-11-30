<script setup lang="ts">
import { MS_ESPERA_MENU } from '~/utils/pressao'

const { estado, carregando, erro, atualizar } = useLab()
const mercado = useMercado()
const { clear: limpar } = useUserSession()
const rota = useRoute()
const menuAberto = ref(false)
const grupos = GRUPOS_NAVEGACAO
useLuzSuperficie()
const tituloPagina = computed(() => secaoNavegacao(rota.path).rotulo || 'Prisma Lab')
useHead({ title: () => `${tituloPagina.value} · Prisma Lab` })

const rotuloSituacao = computed(() => ({
  aoVivo: 'Mercado conectado',
  conectando: 'Conectando',
  reconectando: 'Reconectando',
  desconectado: 'Mercado desconectado',
})[mercado.situacao.value])
// No celular a pílula mostra só o essencial; o texto completo fica no title.
const situacaoCurta = computed(() => ({
  aoVivo: 'Ao vivo',
  conectando: 'Conectando',
  reconectando: 'Reconectando',
  desconectado: 'Offline',
})[mercado.situacao.value])
const formatoAtualizacao = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const atualizadoEm = computed(() => mercado.ultimaMensagem.value ? formatoAtualizacao.format(mercado.ultimaMensagem.value) : '')

let temporizador: ReturnType<typeof setInterval> | undefined
let fixado: MediaQueryList | undefined
function sincronizarMenu() { if (fixado?.matches) menuAberto.value = false }
onMounted(() => {
  void atualizar()
  mercado.iniciar()
  fixado = window.matchMedia('(width > 64rem)')
  fixado.addEventListener('change', sincronizarMenu)
  temporizador = setInterval(() => {
    const processando = estado.value?.experimentos.some(linha => ['ativo', 'encerrando'].includes(linha.experimento.status))
      || estado.value?.backtests.some(teste => ['na_fila', 'executando'].includes(teste.status))
    if (document.visibilityState === 'visible' && processando) void atualizar()
  }, 15000)
})
onBeforeUnmount(() => {
  clearInterval(temporizador)
  clearTimeout(temporizadorFechar)
  fixado?.removeEventListener('change', sincronizarMenu)
  mercado.parar()
})
// Toque num item do menu do celular: o menu espera a luz e o traço prisma do item aparecerem e só
// então desliza para fora. A coreografia lê `menu-fecha-em` para a página nova entrar logo depois.
const menuFechaEm = useState('menu-fecha-em', () => 0)
let temporizadorFechar: ReturnType<typeof setTimeout> | undefined
const MS_SAIDA_MENU = 240
function fecharMenuAposToque() {
  if (!menuAberto.value || temporizadorFechar) return
  const espera = MS_ESPERA_MENU
  menuFechaEm.value = performance.now() + espera + MS_SAIDA_MENU
  temporizadorFechar = setTimeout(() => {
    temporizadorFechar = undefined
    menuAberto.value = false
  }, espera)
}
// Outras navegações (voltar do navegador) fecham na hora; a do toque já tem hora marcada.
watch(() => rota.path, () => { if (!temporizadorFechar) menuAberto.value = false })
async function sair() {
  await limpar()
  menuAberto.value = false
  estado.value = null
  await navigateTo('/entrar')
}
</script>

<template>
  <div class="app-moldura">
    <FundoTecidoCandles modo="app" />
    <a class="pular-conteudo" href="#conteudo">Ir para o conteúdo</a>
    <aside class="barra-lateral">
      <NavegacaoLab :grupos="grupos" @sair="sair" />
    </aside>
    <div class="moldura-principal">
      <header class="barra-topo">
        <div class="barra-topo-grupo controles-celular">
          <!-- Gaveta do vaul: arrastar para a esquerda fecha, acompanhando o dedo. -->
          <UDrawer
            v-model:open="menuAberto"
            direction="left"
            title="Menu do laboratório"
            close
            :handle="false"
            prevent-scroll-restoration
            :ui="{
              // Abre no tempo do vaul e fecha em 240 ms: quem fecha já terminou.
              content: 'w-[min(19rem,calc(100vw-2rem))] rounded-none data-[state=closed]:[animation-duration:240ms]!',
              container: 'gap-0 p-0',
              body: 'flex flex-col p-0',
              // O título fica só para leitores de tela: a marca já abre o menu; o X alinha com ela.
              header: 'absolute top-[calc(env(safe-area-inset-top)+1.5rem)] end-3 z-10 min-h-0 gap-0',
              wrapper: 'sr-only',
              overlay: 'bg-black/70',
            }"
          >
            <button type="button" class="botao-icone" aria-label="Abrir navegação">
              <UIcon name="i-lucide-menu" aria-hidden="true" />
            </button>
            <template #body>
              <NavegacaoLab :grupos="grupos" @navegar="fecharMenuAposToque" @sair="sair" />
            </template>
          </UDrawer>
          <MarcaLab destino="/" />
        </div>
        <div class="rotulo-ambiente">
          <UIcon name="i-lucide-flask-conical" aria-hidden="true" />
          <strong>Binance Spot Demo</strong>
          <span>Saldo virtual</span>
        </div>
        <div class="barra-topo-grupo">
          <span v-if="atualizadoEm && mercado.situacao.value === 'aoVivo'" class="mercado-atualizado" title="Última cotação recebida (horário de Cuiabá)">{{ atualizadoEm }}</span>
          <span
            class="mercado-situacao"
            :class="{ conectado: mercado.situacao.value === 'aoVivo', desconectado: mercado.situacao.value === 'desconectado' }"
            role="status"
            :title="rotuloSituacao"
          ><span class="ponto-status" aria-hidden="true" /><span class="status-longo">{{ rotuloSituacao }}</span><span class="status-curto">{{ situacaoCurta }}</span></span>
          <button
            type="button"
            class="botao-icone"
            aria-label="Atualizar dados do laboratório"
            :disabled="carregando"
            @click="atualizar"
          ><UIcon name="i-lucide-refresh-cw" :class="{ 'animate-spin': carregando }" aria-hidden="true" /></button>
        </div>
      </header>
      <main id="conteudo" class="pagina-conteudo" tabindex="-1">
        <div v-if="erro" class="aviso aviso-erro mb-5" role="alert">
          <UIcon name="i-lucide-circle-alert" aria-hidden="true" />
          <span class="aviso-mensagem">{{ erro }}</span>
          <button type="button" class="link-texto" :disabled="carregando" @click="atualizar">Tentar novamente</button>
        </div>
        <slot />
      </main>
      <footer class="app-rodape">
        <span>Prisma Lab · Pesquisa com dados Binance</span>
        <span>Horário de Cuiabá · USDT</span>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.status-curto { display: none; }
@media (max-width: 35rem) {
  .status-longo { display: none; }
  .status-curto { display: inline; }
}
</style>
