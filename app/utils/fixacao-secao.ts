/**
 * Segura o destaque do índice "Nesta página" na seção clicada. Sem isso, a rolagem suave até a
 * seção passava pelas outras e o destaque voltava para a de origem, percorria as do meio e só no
 * fim chegava à clicada (o traço "pulava" de cima para baixo). Perto do fim da página, a regra de
 * destacar a última seção ainda o tirava da clicada no último quadro.
 */
export function criarFixacaoSecao(tolerancia = 2) {
  let id: string | null = null
  // Posição em que a rolagem programada terminou; NaN enquanto ela está em andamento.
  let assentadaEm = Number.NaN
  return {
    iniciar(secao: string) {
      id = secao
      assentadaEm = Number.NaN
    },
    assentar(rolagemY: number) {
      if (id) assentadaEm = rolagemY
    },
    liberar() {
      id = null
    },
    /** Seção a manter destacada nesta posição, ou `null` para seguir a rolagem. */
    fixadaEm(rolagemY: number) {
      if (!id) return null
      if (Number.isNaN(assentadaEm) || Math.abs(rolagemY - assentadaEm) <= tolerancia) return id
      id = null
      return null
    },
  }
}
