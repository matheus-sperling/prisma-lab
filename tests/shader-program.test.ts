import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { waitForProgramLink } from '../app/utils/shader-program'

const LINK_STATUS = 0x8B82
const COMPLETION_STATUS = 0x91B1

function createContext({ hasParallelCompile, pendingCheckCount = 0 }: { hasParallelCompile: boolean; pendingCheckCount?: number }) {
  let remaining = pendingCheckCount
  const queries: number[] = []
  const gl = {
    LINK_STATUS,
    getExtension: () => hasParallelCompile ? { COMPLETION_STATUS_KHR: COMPLETION_STATUS } : null,
    getProgramParameter: (_program: WebGLProgram, name: number) => {
      queries.push(name)
      return name === COMPLETION_STATUS ? remaining-- <= 0 : true
    },
  }
  return { gl: gl as unknown as WebGL2RenderingContext, queries }
}

describe('espera do shader sem travar a página', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('só termina quando a compilação paralela acaba, sem perguntar pelo resultado antes (a pergunta trava)', async () => {
    const { gl, queries } = createContext({ hasParallelCompile: true, pendingCheckCount: 3 })
    let isLinked = false
    void waitForProgramLink(gl, {}).then(() => { isLinked = true })
    await vi.advanceTimersByTimeAsync(20)
    expect(isLinked).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(isLinked).toBe(true)
    expect(queries).not.toContain(LINK_STATUS)
  })

  it('sem a extensão (Firefox), quem pergunta é um worker, depois de a página mandar tudo à placa de vídeo', async () => {
    const calls: string[] = []
    let answer = () => {}
    vi.stubGlobal('Worker', class {
      onmessage = () => {}
      postMessage() { calls.push('pergunta'); answer = () => this.onmessage() }
      terminate() { calls.push('fim') }
    })
    const { gl, queries } = createContext({ hasParallelCompile: false })
    Object.assign(gl, { flush: () => calls.push('envio') })
    let isLinked = false
    const link = waitForProgramLink(gl, {}).then(() => { isLinked = true })
    await vi.advanceTimersByTimeAsync(2000)
    expect(isLinked).toBe(false)
    answer()
    await link
    expect(calls).toEqual(['envio', 'pergunta', 'fim'])
    expect(queries).toEqual([])
  })

  it('sem worker, solta a página uma vez e segue', async () => {
    vi.stubGlobal('Worker', undefined)
    const { gl, queries } = createContext({ hasParallelCompile: false })
    Object.assign(gl, { flush: () => {} })
    const link = waitForProgramLink(gl, {})
    await vi.advanceTimersByTimeAsync(20)
    await link
    expect(queries).toEqual([])
  })
})
