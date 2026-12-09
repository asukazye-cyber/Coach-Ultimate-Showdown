import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname),
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    // Prévia do ambiente usa um host dinâmico (proxy); liberar para o dev server.
    allowedHosts: true,
    fs: { allow: [resolve(__dirname, '../..')] },
  },
});
