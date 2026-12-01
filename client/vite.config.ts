import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `vite build --mode demo` produces a fully static build (for GitHub Pages)
// that swaps the HTTP API for an in-browser implementation backed by localStorage.
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  plugins: [react(), tailwindcss()],
  define: {
    __DEMO__: JSON.stringify(mode === 'demo'),
  },
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('../shared', import.meta.url)) },
  },
  server: {
    port: 5177,
    proxy: { '/api': 'http://localhost:4300' },
    fs: { allow: ['..'] },
  },
}));
