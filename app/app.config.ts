export default defineAppConfig({
  ui: {
    colors: { primary: 'lime', neutral: 'zinc' },
    button: {
      slots: {
        base: 'cursor-pointer font-medium tracking-[-0.005em] rounded-[var(--radius-control)] min-w-0 text-left transition-[background-color,color,box-shadow] duration-150',
      },
      variants: {
        size: {
          xs: { base: 'min-h-11 px-2.5 py-2 text-xs gap-1.5' },
          sm: { base: 'min-h-11 px-3 py-2 text-sm gap-1.5' },
          md: { base: 'min-h-11 px-3.5 py-2.5 text-sm gap-2' },
          lg: { base: 'min-h-12 px-5 py-3 text-base gap-2' },
        },
      },
      compoundVariants: [
        // O botão principal ganha um brilho interno sutil, como os painéis.
        { color: 'primary', variant: 'solid', class: 'shadow-[inset_0_1px_0_rgb(255_255_255/.35),0_6px_20px_-8px_rgb(182_230_106/.55)] hover:shadow-[inset_0_1px_0_rgb(255_255_255/.4),0_8px_26px_-8px_rgb(182_230_106/.7)]' },
        { color: 'neutral', variant: 'outline', class: 'ring-[var(--control-line)] bg-white/[.02] hover:bg-white/[.05]' },
      ],
      defaultVariants: { size: 'md' },
    },
    // Lista aberta dos campos de escolha (AppSelect): mesmo painel elevado dos menus e modais.
    select: {
      slots: {
        content: 'min-w-(--reka-select-trigger-width) w-max max-w-[min(28rem,calc(100vw-2rem))] max-h-[min(18rem,var(--reka-select-content-available-height,18rem))] rounded-[var(--radius-control)] bg-[var(--panel-raised)] ring-[var(--control-line)] shadow-[var(--shadow-pop)] data-[state=open]:animate-[app-select-in_.14s_ease-out] motion-reduce:animate-none!',
        group: 'p-1.5',
        item: 'min-h-10 items-center gap-2 px-2.5 py-2 text-sm text-[var(--muted)] cursor-pointer before:rounded-[calc(var(--radius-control)-.25rem)] data-highlighted:not-data-disabled:text-[var(--text)] data-highlighted:not-data-disabled:before:bg-white/[.06] data-[state=checked]:text-[var(--text)]',
        itemLabel: 'truncate',
        itemTrailingIcon: 'size-4 text-[var(--accent)]',
      },
    },
    modal: {
      slots: {
        // Fecha mais rápido do que abre: entra em 200 ms (tema), sai em 120 ms.
        content: 'sm:max-w-md rounded-[var(--radius)] bg-[var(--panel)] ring-[var(--line)] shadow-[var(--shadow-pop)] data-[state=closed]:animate-[scale-out_120ms_ease-in] motion-reduce:animate-none!',
        header: 'min-h-0 items-start px-5 py-5 sm:px-6',
        description: 'mt-2 text-sm leading-relaxed',
        footer: 'flex-wrap justify-end px-5 py-4 sm:px-6',
        overlay: 'bg-black/75 backdrop-blur-[2px] data-[state=closed]:animate-[fade-out_120ms_ease-in] motion-reduce:animate-none!',
      },
    },
    slideover: {
      slots: {
        content: 'bg-[var(--sidebar)] ring-[var(--line)] shadow-[var(--shadow-pop)]',
        overlay: 'bg-black/75 backdrop-blur-[2px] data-[state=closed]:animate-[fade-out_140ms_ease-in]',
      },
    },
    toast: {
      slots: {
        root: 'rounded-[var(--radius)] bg-[var(--panel-raised)] ring-[var(--line)] shadow-[var(--shadow-pop)]',
      },
    },
  },
})
