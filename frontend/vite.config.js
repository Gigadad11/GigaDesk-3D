import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/gigadesk3d/',
  server: {
    proxy: {
      '/gigadesk3d/api': {
        target: 'http://localhost:8000',
        rewrite: (path) => path.replace(/^\/gigadesk3d/, ''),
      }
    }
  }
})
