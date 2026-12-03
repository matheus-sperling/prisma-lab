export function useDialogFocus(isOpen: () => boolean) {
  let opener: HTMLElement | null = null

  watch(isOpen, isNowOpen => {
    if (isNowOpen && import.meta.client) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
  }, { flush: 'sync' })

  return {
    onCloseAutoFocus(event: Event) {
      if (opener?.isConnected) {
        event.preventDefault()
        opener.focus({ preventScroll: true })
      }
      opener = null
    },
  }
}
