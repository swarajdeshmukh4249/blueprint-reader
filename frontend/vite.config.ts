import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  build: {
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        // Rollup's automatic chunk-splitting for these heavy, mostly-decorative
        // libraries is non-deterministic across builds — it has flipped between
        // giving three.js its own ~730KB chunk and inlining it into the main
        // entry (which every route pays for, since AppShell's ambient 3D
        // background/cube are eager). Pin them to stable, explicitly named
        // vendor chunks so the entry chunk size doesn't silently regress.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/[\\/](three|@react-three)[\\/]/.test(id)) return 'vendor-three'
          if (/[\\/]recharts[\\/]/.test(id)) return 'vendor-charts'
          if (/[\\/](react-pdf|pdfjs-dist)[\\/]/.test(id)) return 'vendor-pdf'
          if (/[\\/](konva|react-konva)[\\/]/.test(id)) return 'vendor-konva'
          if (/[\\/]web-ifc[\\/]/.test(id)) return 'vendor-ifc'
          return undefined
        },
      },
    },
  },
  plugins: [
    react({
      babel: {
        plugins: [
          'react-dev-locator',
        ],
      },
    }),
    tsconfigPaths()
  ],
  server: {
    // Proxy API calls through Vite so the browser always talks to the same
    // origin (avoids localhost vs 127.0.0.1 and CORS issues in local dev).
    proxy: {
      '/api/v1': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/analyze-blueprint': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      // Only the API's /export/* endpoints; a bare '/export' prefix also swallowed the /exports page.
      '^/export/': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})