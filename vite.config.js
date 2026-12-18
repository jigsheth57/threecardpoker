import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Front end lives in web/ (multi-page: table + play) and builds to dist/, which server.js serves.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: { input: { table: resolve('web/table.html'), play: resolve('web/play.html') } },
    chunkSizeWarningLimit: 900,
  },
  // `npm run dev` runs Vite on :5173 and proxies the game server (run `node server.js` alongside).
  server: { host: true, proxy: { '/api': 'http://localhost:3000', '/ws': { target: 'ws://localhost:3000', ws: true } } },
});
