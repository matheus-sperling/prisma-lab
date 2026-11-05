import type { LabState } from '#shared/types/api'
export function useLab() {
  const state = useState<LabState | null>('lab', () => null)
  const loading = useState('lab-loading', () => false)
  const error = useState<string | null>('lab-error', () => null)
  const toast = useToast()
  async function refresh() {
    if (loading.value) return
    loading.value = true
    try { state.value = await $fetch<LabState>('/api/lab/state'); error.value = null }
    catch (cause) { error.value = apiError(cause) }
    finally { loading.value = false }
  }
  async function api<T = { ok: boolean }>(path: string, body?: unknown, method: 'GET' | 'POST' | 'PUT' = body === undefined ? 'GET' : 'POST'): Promise<T> {
    try { return await $fetch<T>(`/api/lab/${path}`, { method, ...(body !== undefined ? { body: body as Record<string, unknown> } : {}) }) as T }
    catch (cause) { const message = apiError(cause); toast.add({ title: 'Não foi possível concluir', description: message, color: 'error' }); throw cause }
  }
  return { state, loading, error, refresh, api, isAdmin: computed(() => state.value?.user.role === 'admin') }
}
export function apiError(error: unknown): string {
  const e = error as { data?: { statusMessage?: string; message?: string }; message?: string }
  return e?.data?.statusMessage ?? e?.data?.message ?? e?.message ?? 'Verifique sua conexão e tente novamente.'
}
