import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: Object.fromEntries(['/api', '/mcp', '/.well-known'].map(p => [p, `http://127.0.0.1:${process.env.API_PORT ?? 3000}`])) },
})
