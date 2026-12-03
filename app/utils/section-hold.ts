/**
 * Segura o destaque do índice "Nesta página" na seção clicada. Sem isso, a rolagem suave até a
 * seção passava pelas outras e o destaque voltava para a de origem, percorria as do meio e só no
 * fim chegava à clicada (o traço "pulava" de cima para baixo). Perto do fim da página, a regra de
 * destacar a última seção ainda o tirava da clicada no último quadro.
 */
export function createSectionHold(tolerance = 2) {
  let id: string | null = null
  // Posição em que a rolagem programada terminou; NaN enquanto ela está em andamento.
  let settledAt = Number.NaN
  return {
    start(section: string) {
      id = section
      settledAt = Number.NaN
    },
    settle(scrollY: number) {
      if (id) settledAt = scrollY
    },
    release() {
      id = null
    },
    /** Seção a manter destacada nesta posição, ou `null` para seguir a rolagem. */
    getHeldSection(scrollY: number) {
      if (!id) return null
      if (Number.isNaN(settledAt) || Math.abs(scrollY - settledAt) <= tolerance) return id
      id = null
      return null
    },
  }
}
