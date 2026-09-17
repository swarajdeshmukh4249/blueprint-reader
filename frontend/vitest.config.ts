import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import sitemap from 'vite-plugin-sitemap'

export default defineConfig({
  plugins: [
    react(),
    tsconfigPaths(),
    sitemap({
      hostname: 'https://archvision.me'
    })
  ],
  resolve: {
    // vite-tsconfig-paths resolves `@/*` by reading tsconfig.json's
    // include/exclude, and tsconfig.json excludes *.test.tsx (to keep
    // `tsc -b` from type-checking test files during the production build).
    // That leaves the plugin blind to aliases used inside test files
    // themselves, so pin the alias explicitly for the test runner too.
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
  },
})