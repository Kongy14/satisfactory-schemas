import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages sert le site sous /satisfactory-schemas/
export default defineConfig({
  base: './',
  plugins: [react()],
})
