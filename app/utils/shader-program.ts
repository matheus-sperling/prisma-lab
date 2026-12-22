// Espera de shader sem travar a página. Perguntar LINK_STATUS logo após linkProgram segura o
// JavaScript (e as animações da tela) até o driver terminar de compilar, o que passa de meio segundo.

const POLL_MS = 10

/** Um contexto WebGL de 1 px que lê o próprio pixel: a leitura só volta quando a fila da placa anda. */
const PROBE_SOURCE = `const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
onmessage = () => { gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); postMessage(0) }`

export interface GpuProbe {
  /** Resolve quando a placa de vídeo terminou tudo o que `gl` já pediu (compilar ou desenhar). */
  wait: (gl: WebGL2RenderingContext) => Promise<void>
  discard: () => void
}

/**
 * Sonda da fila da placa de vídeo. O Firefox não tem compilação paralela, e lá qualquer pergunta sobre
 * o shader segura a página inteira. Quem pergunta então é um worker: os contextos WebGL dividem a mesma
 * fila, a pergunta dele fica atrás da compilação e a página segue animando.
 */
export function createGpuProbe(): GpuProbe {
  let worker: Worker | undefined
  const pending: (() => void)[] = []
  const release = () => { for (const resolve of pending.splice(0)) resolve() }
  try {
    const url = URL.createObjectURL(new Blob([PROBE_SOURCE], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = () => pending.shift()?.()
    worker.onerror = () => {
      worker?.terminate()
      worker = undefined
      release()
    }
  }
  catch { /* Sem worker, só devolve a vez ao navegador. */ }
  return {
    wait: (gl) => {
      // Sem o flush, os pedidos ainda estariam na página, e a sonda passaria na frente deles.
      gl.flush()
      return new Promise((resolve) => {
        if (!worker) return void setTimeout(resolve, POLL_MS)
        pending.push(resolve)
        worker.postMessage(0)
      })
    },
    discard: () => {
      worker?.terminate()
      worker = undefined
      release()
    },
  }
}

/**
 * Resolve quando o programa terminou de compilar, sem ler o resultado: quem chama confere
 * LINK_STATUS depois.
 */
export async function waitForProgramLink(gl: WebGL2RenderingContext, program: WebGLProgram): Promise<void> {
  const parallelCompile = gl.getExtension('KHR_parallel_shader_compile')
  if (!parallelCompile) {
    const probe = createGpuProbe()
    await probe.wait(gl)
    probe.discard()
    return
  }
  do {
    await new Promise(resolve => setTimeout(resolve, POLL_MS))
  } while (gl.getProgramParameter(program, parallelCompile.COMPLETION_STATUS_KHR) === false)
}
