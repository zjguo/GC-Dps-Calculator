import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // GitHub Pages serves the site from /GC-Dps-Calculator/
  plugins: [svelte()],
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
