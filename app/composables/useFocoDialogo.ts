export function useFocoDialogo(estaAberto: () => boolean) {
  let abridor: HTMLElement | null = null

  watch(estaAberto, aberto => {
    if (aberto && import.meta.client) {
      abridor = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
  }, { flush: 'sync' })

  return {
    onCloseAutoFocus(evento: Event) {
      if (abridor?.isConnected) {
        evento.preventDefault()
        abridor.focus({ preventScroll: true })
      }
      abridor = null
    },
  }
}
