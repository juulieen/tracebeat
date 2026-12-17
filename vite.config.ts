import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  // Browser extension packages reserve filenames beginning with an underscore.
  build: { rolldownOptions: { output: { chunkFileNames: 'assets/chunk-[name]-[hash].js' } } },
})
