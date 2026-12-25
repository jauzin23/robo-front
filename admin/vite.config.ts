import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),tailwindcss(),
    {
      name: 'serve-env-js',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/env.js') {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            const apiUrl = (process.env.VITE_API_URL || process.env.API_BASE_URL || '').trim();
            res.end('window.__ENV__ = ' + JSON.stringify({ apiUrl }) + ';\n');
            return;
          }
          next();
        });
      },
    },
  ],
  build: {
    outDir: 'build',
    // O Mantine escolhe o esquema de cores em execução; preservamos light-dark().
    cssTarget: 'esnext',
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: {
      '/admin': 'http://127.0.0.1:3001',
      '/uploads': 'http://127.0.0.1:3001',
      '/health': 'http://127.0.0.1:3001',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    restoreMocks: true,
    testTimeout: 15000,
  },
});
