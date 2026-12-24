import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
    build: {
    outDir: '../extension/dist/webview',
    emptyOutDir: true,
    rollupOptions: {
      output: { entryFileNames: 'index.js', assetFileNames: '[name][extname]' },
    },
  },
})
