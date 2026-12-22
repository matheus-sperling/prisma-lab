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
  afterEach(() => { vi.useRealTimers() })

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

  it('sem a extensão, solta a página uma vez e segue', async () => {
    const { gl, queries } = createContext({ hasParallelCompile: false })
    const link = waitForProgramLink(gl, {})
    await vi.advanceTimersByTimeAsync(20)
    await link
    expect(queries).toEqual([])
  })
})
