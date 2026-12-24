/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5317, proxy: { '/api': 'http://127.0.0.1:4317' } },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], css: false },
});
