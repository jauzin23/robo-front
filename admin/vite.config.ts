import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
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
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    restoreMocks: true,
    testTimeout: 15000,
  },
});
