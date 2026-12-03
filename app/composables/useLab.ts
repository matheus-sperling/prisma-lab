import type { LabState } from '#shared/types/api'
import { canManageLab } from '#shared/utils/access'
export function useLab() {
  const state = useState<LabState | null>('lab', () => null)
  const isLoading = useState('lab-loading', () => false)
  const error = useState<string | null>('lab-error', () => null)
  const toast = useToast()
  const { clear: clearSession, session } = useUserSession()
  const router = useRouter()
  async function refresh() {
    if (isLoading.value) return
    isLoading.value = true
    try { state.value = await $fetch<LabState>('/api/lab/state'); error.value = null }
    catch (cause) {
      error.value = getApiErrorMessage(cause)
      if ((cause as { status?: number })?.status === 401) {
        state.value = null
        await clearSession().catch(() => { session.value = null })
        await router.replace({ path: '/entrar', query: { google: 'expirada' } })
      }
    }
    finally { isLoading.value = false }
  }
  async function api<T = { ok: boolean }>(path: string, body?: unknown, method: 'GET' | 'POST' | 'PUT' = body === undefined ? 'GET' : 'POST'): Promise<T> {
    try { return await $fetch<T>(`/api/lab/${path}`, { method, ...(body !== undefined ? { body: body as Record<string, unknown> } : {}) }) as T }
    catch (cause) { const message = getApiErrorMessage(cause); toast.add({ title: 'Não foi possível concluir', description: message, color: 'error' }); throw cause }
  }
  return { state, isLoading, error, refresh, api, canManage: computed(() => canManageLab(state.value?.user.role)) }
}
export function getApiErrorMessage(error: unknown): string {
  const e = error as { data?: { statusMessage?: string; message?: string }; message?: string }
  return e?.data?.statusMessage ?? e?.data?.message ?? e?.message ?? 'Verifique sua conexão e tente novamente.'
}
