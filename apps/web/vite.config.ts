import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The page takes its colours and type from the design system in ../../design (tokens.css), so the dev server may read
// files from the repo root as well as from apps/web.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [resolve(__dirname, '../..')] } },
  // Remotion and React are most of the script (about 190 KB gzipped)
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
})
