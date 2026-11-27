export default defineAppConfig({
  ui: {
    colors: { primary: 'lime', neutral: 'slate' },
    button: {
      slots: { base: 'cursor-pointer font-semibold rounded-lg min-w-0 text-left' },
      variants: {
        size: {
          xs: { base: 'min-h-11 px-2.5 py-2 text-xs gap-1.5' },
          sm: { base: 'min-h-11 px-3 py-2 text-sm gap-1.5' },
          md: { base: 'min-h-11 px-3.5 py-2.5 text-sm gap-2' },
          lg: { base: 'min-h-12 px-5 py-3 text-base gap-2' },
        },
      },
      defaultVariants: { size: 'md' },
    },
    modal: {
      slots: {
        content: 'sm:max-w-md rounded-[var(--radius)] bg-[var(--panel)] ring-[var(--control-line)] motion-reduce:animate-none!',
        header: 'min-h-0 items-start px-5 py-5 sm:px-6',
        description: 'mt-2 text-sm leading-relaxed',
        footer: 'flex-wrap justify-end px-5 py-4 sm:px-6',
        overlay: 'bg-black/70 motion-reduce:animate-none!',
      },
    },
  },
})
