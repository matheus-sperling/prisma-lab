import type { EstadoLab } from '#shared/types/api'
import { podeGerenciarLab } from '#shared/utils/acesso'
export function useLab() {
  const estado = useState<EstadoLab | null>('lab', () => null)
  const carregando = useState('lab-carregando', () => false)
  const erro = useState<string | null>('lab-erro', () => null)
  const toast = useToast()
  const { clear: limparSessao, session: sessao } = useUserSession()
  const roteador = useRouter()
  async function atualizar() {
    if (carregando.value) return
    carregando.value = true
    try { estado.value = await $fetch<EstadoLab>('/api/lab/estado'); erro.value = null }
    catch (causa) {
      erro.value = erroDaApi(causa)
      if ((causa as { status?: number })?.status === 401) {
        estado.value = null
        await limparSessao().catch(() => { sessao.value = null })
        await roteador.replace({ path: '/entrar', query: { google: 'expirada' } })
      }
    }
    finally { carregando.value = false }
  }
  async function api<T = { ok: boolean }>(caminho: string, corpo?: unknown, metodo: 'GET' | 'POST' | 'PUT' = corpo === undefined ? 'GET' : 'POST'): Promise<T> {
    try { return await $fetch<T>(`/api/lab/${caminho}`, { method: metodo, ...(corpo !== undefined ? { body: corpo as Record<string, unknown> } : {}) }) as T }
    catch (causa) { const mensagem = erroDaApi(causa); toast.add({ title: 'Não foi possível concluir', description: mensagem, color: 'error' }); throw causa }
  }
  return { estado, carregando, erro, atualizar, api, podeGerenciar: computed(() => podeGerenciarLab(estado.value?.usuario.papel)) }
}
export function erroDaApi(erro: unknown): string {
  const e = erro as { data?: { statusMessage?: string; message?: string }; message?: string }
  return e?.data?.statusMessage ?? e?.data?.message ?? e?.message ?? 'Verifique sua conexão e tente novamente.'
}
