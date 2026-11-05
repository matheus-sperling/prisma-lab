export default defineAppConfig({
  ui: {
    colors: { primary: 'lime', neutral: 'slate' },
    button: {
      slots: { base: 'cursor-pointer font-medium' },
      variants: {
        size: {
          xs: { base: 'min-h-10 px-3 py-2 text-sm gap-2' },
          sm: { base: 'min-h-11 px-3.5 py-2.5 text-sm gap-2' },
          md: { base: 'min-h-12 px-4 py-3 text-base gap-2' },
          lg: { base: 'min-h-13 px-5 py-3.5 text-base gap-2.5' },
          xl: { base: 'min-h-14 px-6 py-4 text-lg gap-2.5' },
        },
      },
      defaultVariants: { size: 'md' },
    },
  },
})
