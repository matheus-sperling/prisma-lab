// Espera de shader sem travar a página. Perguntar LINK_STATUS logo após linkProgram segura o
// JavaScript (e as animações da tela) até o driver terminar de compilar, o que passa de meio segundo.

const POLL_MS = 10

/**
 * Resolve quando o programa terminou de compilar, sem ler o resultado: quem chama confere
 * LINK_STATUS depois. Sem a compilação paralela, só devolve a vez ao navegador antes da conferência.
 */
export async function waitForProgramLink(gl: WebGL2RenderingContext, program: WebGLProgram): Promise<void> {
  const parallelCompile = gl.getExtension('KHR_parallel_shader_compile')
  do {
    await new Promise(resolve => setTimeout(resolve, POLL_MS))
  } while (parallelCompile && gl.getProgramParameter(program, parallelCompile.COMPLETION_STATUS_KHR) === false)
}
