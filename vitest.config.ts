import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Odpowiednik reguły turbopack z next.config: import pliku .md daje jego tekst.
  plugins: [
    {
      name: 'markdown-as-text',
      transform(code, id) {
        if (id.endsWith('.md')) return `export default ${JSON.stringify(code)}`
      },
    },
  ],
  test: {
    include: ['**/*.test.ts'],
  },
})
