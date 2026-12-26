import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// По време на разработка WebSocket заявките отиват към онлайн сървъра (tsx server/index.ts).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: false,
    proxy: {
      '/ws': { target: 'ws://localhost:8787', ws: true },
      '/healthz': { target: 'http://localhost:8787' },
      '/api': { target: 'http://localhost:8787' },
    },
  },
  build: { target: 'es2022' },
});
